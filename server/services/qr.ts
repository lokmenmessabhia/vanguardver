import QRCode from 'qrcode';
import type { AuthUser } from '../auth.js';
import type { Presence, PresenceValidation, Session } from '../../shared/types.js';
import { mapPresence, supabase } from '../supabase.js';
import { HttpError, sessionEnd } from '../utils.js';
import { buildPublicBaseUrl, getPreferredLanIpv4 } from '../network.js';
import { getAttendanceGroup, markAttendanceOpened } from './attendance.js';
import { writeAudit } from './audit.js';
import { notifyUser } from './notifications.js';
import { getQrTtlSeconds, issueSignedToken, verifySignedToken } from './qrToken.js';
import { getSession } from './sessions.js';

const WINDOW_MINUTES = Number(process.env.QR_SCAN_WINDOW_MINUTES || 15);
const ENFORCE_WINDOW = process.env.QR_ENFORCE_WINDOW === 'true';

function assertScanWindow(session: Session): void {
  // En mode démonstration (par défaut), le QR peut être affiché et scanné à
  // tout moment pour une séance publiée. Mettre QR_ENFORCE_WINDOW=true pour
  // n'autoriser le scan que dans la fenêtre ± QR_SCAN_WINDOW_MINUTES.
  if (!ENFORCE_WINDOW) return;
  const start = new Date(`${session.jour}T${session.creneau.debut}:00`);
  const end = sessionEnd(session);
  const margin = WINDOW_MINUTES * 60_000;
  const now = new Date();
  if (now.getTime() < start.getTime() - margin) {
    throw new HttpError(409, 'Le scan QR n’est pas encore ouvert pour cette séance.');
  }
  if (now.getTime() > end.getTime() + margin) {
    throw new HttpError(409, 'La fenêtre de scan QR est fermée pour cette séance.');
  }
}

function assertPublished(session: Session): void {
  if (session.statut !== 'publiee' && session.statut !== 'rattrapage') {
    throw new HttpError(409, 'La séance doit être publiée avant l’appel QR.');
  }
}

export async function issueQrToken(
  sessionId: string,
  actor: AuthUser,
  requestOrigin?: string,
): Promise<{
  token: string;
  expiresAt: string;
  scanUrl: string;
  dataUrl: string;
  ttlSeconds: number;
  windowMinutes: number;
}> {
  const session = await getSession(sessionId);
  if (actor.role !== 'A2' || actor.uid !== session.enseignantId) {
    throw new HttpError(403, 'Seul l’enseignant titulaire peut afficher le QR de cette séance.');
  }
  if (session.statut === 'annulee') {
    throw new HttpError(
      409,
      'Cette séance est annulée : aucun QR ne peut être affiché. Ouvre la séance de rattrapage éventuelle.',
    );
  }
  assertPublished(session);
  assertScanWindow(session);
  await markAttendanceOpened(session, actor);
  const { token, payload } = issueSignedToken(sessionId);
  const baseUrl = buildPublicBaseUrl({
    configured: process.env.APP_PUBLIC_URL,
    requestOrigin,
    lanIp: getPreferredLanIpv4(),
  });
  const scanUrl = `${baseUrl}/scan?token=${encodeURIComponent(token)}`;
  const dataUrl = await QRCode.toDataURL(scanUrl, {
    width: 360,
    margin: 1,
    color: { dark: '#0f2742', light: '#ffffff' },
  });
  return {
    token,
    expiresAt: new Date(payload.exp).toISOString(),
    scanUrl,
    dataUrl,
    ttlSeconds: getQrTtlSeconds(),
    windowMinutes: WINDOW_MINUTES,
  };
}

export async function scanQr(
  token: string,
  actor: AuthUser,
): Promise<{ presence: Presence; session: Session; duplicate: boolean }> {
  if (actor.role !== 'A1') {
    throw new HttpError(403, 'Seul un étudiant peut scanner une présence.');
  }
  const payload = verifySignedToken(token);
  const session = await getSession(payload.sid);
  assertPublished(session);
  if (session.appelClosAt) {
    throw new HttpError(409, 'L’appel est déjà clôturé pour cette séance.');
  }
  const group = await getAttendanceGroup(session);
  const inAudience = group.etudiants.some((student) => student.id === actor.uid);
  if (!inAudience) {
    throw new HttpError(403, 'Vous n’êtes pas inscrit au groupe de cette séance.');
  }
  assertScanWindow(session);

  const { data: userRow } = await supabase
    .from('users')
    .select('nom')
    .eq('id', actor.uid)
    .maybeSingle();
  const nom = String(userRow?.nom || actor.email || 'Étudiant');
  const presenceId = `${session.id}_${actor.uid}`;

  const { data: existingRow } = await supabase
    .from('presences')
    .select('*')
    .eq('id', presenceId)
    .maybeSingle();
  if (existingRow) {
    const presence = mapPresence(existingRow);
    if (presence.mode === 'qr' && presence.validation === 'en_attente') {
      return { presence, session, duplicate: true };
    }
    throw new HttpError(409, 'Une présence a déjà été enregistrée pour cette séance.');
  }

  const horodatage = new Date().toISOString();
  const presence: Presence = {
    id: presenceId,
    seanceId: session.id,
    etudiantId: actor.uid,
    etudiantNom: nom,
    statut: 'present',
    mode: 'qr',
    validation: 'en_attente',
    horodatage,
    moduleId: session.moduleId,
    groupeId: session.groupeId,
    enseignantId: session.enseignantId,
    departement: session.departement,
    faculte: session.faculte,
  };

  const { error: insertError } = await supabase.from('presences').insert({
    id: presenceId,
    seance_id: session.id,
    etudiant_id: actor.uid,
    etudiant_nom: nom,
    statut: 'present',
    mode: 'qr',
    validation: 'en_attente',
    horodatage,
    module_id: session.moduleId,
    groupe_id: session.groupeId,
    enseignant_id: session.enseignantId,
    departement: session.departement,
    faculte: session.faculte,
  });

  if (insertError) {
    if (insertError.code === '23505') {
      const { data: raced } = await supabase
        .from('presences')
        .select('*')
        .eq('id', presenceId)
        .maybeSingle();
      if (raced) {
        const racedPresence = mapPresence(raced);
        if (racedPresence.mode === 'qr' && racedPresence.validation === 'en_attente') {
          return { presence: racedPresence, session, duplicate: true };
        }
        throw new HttpError(409, 'Une présence a déjà été enregistrée pour cette séance.');
      }
    }
    throw new HttpError(500, insertError.message);
  }

  await writeAudit({
    actor,
    action: 'QR_SCAN_EN_ATTENTE',
    entite: 'seance',
    entiteId: session.id,
    metadata: { presenceId, etudiantId: actor.uid, tokenId: payload.jti },
  });
  return { presence, session, duplicate: false };
}

export async function validateQrScan(params: {
  sessionId: string;
  etudiantId: string;
  decision: Extract<PresenceValidation, 'validee' | 'refusee'>;
  actor: AuthUser;
}): Promise<Presence> {
  const { sessionId, etudiantId, decision, actor } = params;
  const session = await getSession(sessionId);
  if (actor.role !== 'A2' || actor.uid !== session.enseignantId) {
    throw new HttpError(403, 'Seul l’enseignant titulaire peut valider les scans.');
  }
  if (session.statut === 'annulee') {
    throw new HttpError(409, 'Cette séance est annulée : les scans ne peuvent pas être validés.');
  }
  assertPublished(session);
  if (session.appelClosAt) {
    throw new HttpError(409, 'L’appel est déjà clôturé.');
  }

  const presenceId = `${sessionId}_${etudiantId}`;
  const { data: existingRow, error: fetchError } = await supabase
    .from('presences')
    .select('*')
    .eq('id', presenceId)
    .maybeSingle();
  if (fetchError) throw new HttpError(500, fetchError.message);
  if (!existingRow) throw new HttpError(404, 'Scan introuvable.');
  const presence = mapPresence(existingRow);
  if (presence.mode !== 'qr' || presence.validation !== 'en_attente') {
    throw new HttpError(409, 'Ce scan a déjà été traité.');
  }
  const group = await getAttendanceGroup(session);
  const inAudience = group.etudiants.some((student) => student.id === etudiantId);
  if (!inAudience && decision === 'validee') {
    throw new HttpError(422, 'Cet étudiant n’appartient pas au groupe de cette séance.');
  }

  const now = new Date().toISOString();
  const nextStatut = decision === 'validee' ? 'present' : 'absent';
  const { data: updatedRow, error: updateError } = await supabase
    .from('presences')
    .update({
      statut: nextStatut,
      validation: decision,
      validee_at: now,
      validee_par: actor.uid,
    })
    .eq('id', presenceId)
    .select('*')
    .single();
  if (updateError) throw new HttpError(500, updateError.message);

  await notifyUser(
    etudiantId,
    {
      type: 'systeme',
      titre: decision === 'validee' ? 'Présence QR validée' : 'Présence QR refusée',
      message:
        decision === 'validee'
          ? `Votre présence en ${session.moduleIntitule} (${session.jour}) a été validée.`
          : `Votre présence en ${session.moduleIntitule} (${session.jour}) n’a pas été validée.`,
      lien: '/mes-absences',
    },
    `qr_${presence.id}`,
  );
  await writeAudit({
    actor,
    action: decision === 'validee' ? 'QR_PRESENCE_VALIDEE' : 'QR_PRESENCE_REFUSEE',
    entite: 'seance',
    entiteId: sessionId,
    metadata: { etudiantId, presenceId: presence.id },
  });
  return mapPresence(updatedRow);
}
