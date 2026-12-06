import type { AuthUser } from '../auth.js';
import type {
  AbsenceEnseignant,
  AbsenceEnseignantStats,
  Session,
  UserProfile,
} from '../../shared/types.js';
import { mapSession, mapUserProfile, supabase } from '../supabase.js';
import { canManageDepartment } from '../rbac.js';
import { HttpError, overlaps } from '../utils.js';
import { writeAudit } from './audit.js';
import { notifyN1Department, notifyUser } from './notifications.js';
import { emailUser, longDate } from './mailer.js';
import { getSession, notifySessionAudience, replaceSessionTeacher } from './sessions.js';

import {
  buildMonthlyTeacherAbsenceReport,
  isValidMonth,
  previousMonth,
  type MonthlyTeacherAbsenceReport,
} from '../teacherAbsenceReport.js';

/** AE-02 / AE-04 : statut d'absence porté par les séances (visible des étudiants). */
async function flagSessions(ids: string[], patch: Record<string, unknown>): Promise<void> {
  if (!ids.length) return;
  await supabase.from('seances').update(patch).in('id', ids);
}

async function notifyCancelled(ids: string[], motif: string): Promise<void> {
  if (!ids.length) return;
  const { data } = await supabase.from('seances').select('*').in('id', ids);
  for (const session of (data || []).map(mapSession)) {
    await notifySessionAudience(session, {
      type: 'absence_enseignant',
      titre: 'Séance annulée',
      message: `« ${session.moduleIntitule} » (${session.type}) du ${session.jour} à ${session.creneau.debut} est annulée : enseignant absent.${motif ? ` ${motif}` : ''} Un rattrapage ou un remplacement vous sera communiqué.`,
    });
  }
}

/** RG-14 : délai après le début de séance au-delà duquel l'absence est présumée. */
export const ABSENCE_DETECTION_DELAY_MINUTES = 15;

function mapAbsence(row: Record<string, unknown>): AbsenceEnseignant {
  return {
    id: String(row.id),
    enseignantId: String(row.enseignant_id),
    enseignantNom: String(row.enseignant_nom),
    seanceId: row.seance_id ? String(row.seance_id) : null,
    seance: row.seances ? mapSession(row.seances as Record<string, unknown>) : null,
    dateDebut: String(row.date_debut),
    dateFin: String(row.date_fin),
    origine: row.origine as AbsenceEnseignant['origine'],
    statut: row.statut as AbsenceEnseignant['statut'],
    motif: String(row.motif ?? ''),
    decisionMotif: String(row.decision_motif ?? ''),
    decideurId: row.decideur_id ? String(row.decideur_id) : null,
    decidedAt: row.decided_at ? String(row.decided_at) : null,
    action: (row.action as AbsenceEnseignant['action']) || 'aucune',
    remplacantId: row.remplacant_id ? String(row.remplacant_id) : null,
    remplacantNom: row.remplacant_nom ? String(row.remplacant_nom) : null,
    seancesIds: Array.isArray(row.seances_ids) ? (row.seances_ids as unknown[]).map(String) : [],
    departement: String(row.departement),
    faculte: String(row.faculte),
    createdAt: String(row.created_at),
  };
}

function localIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function sessionStart(session: Session): Date {
  return new Date(`${session.jour}T${session.creneau.debut}:00`);
}

let detectionRunning = false;

/**
 * Détection automatique (RG-14) : séance publiée du jour, commencée depuis plus de 15 min,
 * sans appel ouvert ni présence enregistrée → absence présumée, notifiée à l'enseignant et au N1.
 */
export async function detectPresumedAbsences(now = new Date()): Promise<number> {
  if (detectionRunning) return 0;
  detectionRunning = true;
  try {
    const today = localIsoDate(now);
    const { data, error } = await supabase
      .from('seances')
      .select('*')
      .eq('jour', today)
      .in('statut', ['publiee', 'rattrapage'])
      .is('appel_ouvert_at', null)
      .is('appel_clos_at', null);
    if (error) return 0; // migration 0015 non appliquée : détection inactive
    const due = (data || [])
      .map(mapSession)
      .filter((s) => now.getTime() - sessionStart(s).getTime() >= ABSENCE_DETECTION_DELAY_MINUTES * 60_000);
    if (!due.length) return 0;

    const ids = due.map((s) => s.id);
    const [{ data: presenceRows }, { data: existingRows }, { data: declaredRows }] = await Promise.all([
      supabase.from('presences').select('seance_id').in('seance_id', ids),
      supabase.from('absences_enseignants').select('seance_id').in('seance_id', ids),
      supabase
        .from('absences_enseignants')
        .select('enseignant_id, date_debut, date_fin, seances_ids')
        .eq('origine', 'declaree')
        .lte('date_debut', today)
        .gte('date_fin', today)
        .neq('statut', 'annulee'),
    ]);
    const withPresence = new Set((presenceRows || []).map((r) => String(r.seance_id)));
    const alreadyTracked = new Set((existingRows || []).map((r) => String(r.seance_id)));
    const declaredTeachers = new Set((declaredRows || []).map((r) => String(r.enseignant_id)));

    let created = 0;
    for (const session of due) {
      if (withPresence.has(session.id) || alreadyTracked.has(session.id)) continue;
      if (declaredTeachers.has(session.enseignantId)) continue; // absence déjà déclarée
      const { error: insError } = await supabase.from('absences_enseignants').insert({
        enseignant_id: session.enseignantId,
        enseignant_nom: session.enseignantNom,
        seance_id: session.id,
        date_debut: session.jour,
        date_fin: session.jour,
        origine: 'detectee',
        statut: 'presumee',
        seances_ids: [session.id],
        departement: session.departement,
        faculte: session.faculte,
      });
      if (insError) continue; // doublon concurrent (index unique) : ignoré
      created += 1;
      await flagSessions([session.id], { enseignant_absent: 'presume' });
      emailUser(session.enseignantId, {
        subject: `Absence présumée : ${session.moduleIntitule} (${session.creneau.debut})`,
        heading: 'Aucun appel n’a été ouvert pour votre séance',
        message: 'Votre séance est marquée « enseignant absent présumé » et le chef de département a été prévenu. Si vous étiez présent ou en retard, régularisez dès que possible.',
        details: [`${longDate(session.jour)}, ${session.creneau.debut}–${session.creneau.fin}`, `${session.moduleIntitule} (${session.type}) — ${session.groupeLibelle} — salle ${session.salleCode}`],
        actionLabel: 'Régulariser',
        actionPath: '/absences-enseignants',
      });
      await notifyUser(session.enseignantId, {
        type: 'absence_enseignant',
        titre: 'Absence présumée',
        message: `Aucun appel n’a été ouvert pour « ${session.moduleIntitule} » (${session.creneau.debut}). Confirmez votre présence ou régularisez votre absence.`,
        lien: '/absences-enseignants',
      });
      await notifyN1Department(session.departement, {
        type: 'absence_enseignant',
        titre: 'Absence enseignant présumée',
        message: `${session.enseignantNom} : aucun appel 15 min après le début de « ${session.moduleIntitule} » (${session.groupeLibelle}, ${session.creneau.debut}, salle ${session.salleCode}).`,
        lien: '/absences-enseignants',
      });
    }
    return created;
  } finally {
    detectionRunning = false;
  }
}

export function startAbsenceDetectionLoop(intervalMs = 60_000): void {
  const tick = () => {
    detectPresumedAbsences().catch((error) => {
      console.warn('[absences] détection impossible :', error instanceof Error ? error.message : error);
    });
  };
  setTimeout(tick, 5_000);
  setInterval(tick, intervalMs).unref();
}

async function getAbsence(id: string): Promise<AbsenceEnseignant> {
  const { data, error } = await supabase
    .from('absences_enseignants')
    .select('*, seances(*)')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new HttpError(500, error.message);
  if (!data) throw new HttpError(404, 'Absence introuvable.');
  return mapAbsence(data);
}

export async function listTeacherAbsences(actor: AuthUser): Promise<AbsenceEnseignant[]> {
  await detectPresumedAbsences();
  let query = supabase
    .from('absences_enseignants')
    .select('*, seances(*)')
    .order('created_at', { ascending: false })
    .limit(300);
  if (actor.role === 'A2') query = query.eq('enseignant_id', actor.uid);
  else if (actor.role === 'N1') query = query.eq('departement', actor.departement || '');
  else if (actor.role === 'N2') query = query.eq('faculte', actor.faculte || '');
  else if (actor.role !== 'N3') throw new HttpError(403, 'Accès réservé.');
  const { data, error } = await query;
  if (error) throw new HttpError(500, error.message);
  return (data || []).map(mapAbsence);
}

/** AE-05 : tableau de bord des absences par enseignant. */
export async function getTeacherAbsenceStats(actor: AuthUser): Promise<AbsenceEnseignantStats[]> {
  const absences = await listTeacherAbsences(actor);
  const byTeacher = new Map<string, AbsenceEnseignantStats>();
  for (const a of absences) {
    if (a.statut === 'annulee') continue;
    const stat = byTeacher.get(a.enseignantId) || {
      enseignantId: a.enseignantId,
      enseignantNom: a.enseignantNom,
      total: 0,
      justifiees: 0,
      injustifiees: 0,
      enAttente: 0,
      remplacees: 0,
    };
    stat.total += 1;
    if (a.statut === 'justifiee') stat.justifiees += 1;
    else if (a.statut === 'injustifiee') stat.injustifiees += 1;
    else stat.enAttente += 1;
    if (a.action === 'remplacement') stat.remplacees += 1;
    byTeacher.set(a.enseignantId, stat);
  }
  return [...byTeacher.values()].sort((a, b) => b.total - a.total);
}

/** AE-01 : déclaration par l'enseignant (une séance ou une période). */
export async function declareTeacherAbsence(
  input: { dateDebut: string; dateFin: string; seanceId?: string; motif: string },
  actor: AuthUser,
): Promise<AbsenceEnseignant> {
  if (actor.role !== 'A2') throw new HttpError(403, 'Seul un enseignant déclare sa propre absence.');
  if (input.dateDebut > input.dateFin) throw new HttpError(422, 'La période est invalide.');

  let seancesIds: string[] = [];
  let departement = actor.departement || '';
  let faculte = actor.faculte || '';
  if (input.seanceId) {
    const session = await getSession(input.seanceId);
    if (session.enseignantId !== actor.uid) throw new HttpError(403, 'Cette séance ne vous est pas attribuée.');
    seancesIds = [session.id];
    departement = session.departement;
    faculte = session.faculte;
  } else {
    const { data, error } = await supabase
      .from('seances')
      .select('id')
      .eq('enseignant_id', actor.uid)
      .in('statut', ['publiee', 'rattrapage'])
      .gte('jour', input.dateDebut)
      .lte('jour', input.dateFin);
    if (error) throw new HttpError(500, error.message);
    seancesIds = (data || []).map((r) => String(r.id));
  }

  const { data: me } = await supabase.from('users').select('nom').eq('id', actor.uid).maybeSingle();
  const nom = me?.nom ? String(me.nom) : actor.email || actor.uid;
  const { data, error } = await supabase
    .from('absences_enseignants')
    .insert({
      enseignant_id: actor.uid,
      enseignant_nom: nom,
      seance_id: input.seanceId || null,
      date_debut: input.dateDebut,
      date_fin: input.dateFin,
      origine: 'declaree',
      statut: 'declaree',
      motif: input.motif,
      seances_ids: seancesIds,
      departement,
      faculte,
    })
    .select('*, seances(*)')
    .single();
  if (error) throw new HttpError(500, error.message);
  const absence = mapAbsence(data);
  // AE-01 / AE-04 : la séance apparaît annulée et les étudiants des groupes concernés sont prévenus.
  const futureIds = await (async () => {
    if (!seancesIds.length) return [];
    const { data: rows } = await supabase.from('seances').select('id, statut').in('id', seancesIds);
    return (rows || []).filter((r) => r.statut !== 'annulee').map((r) => String(r.id));
  })();
  await flagSessions(futureIds, { statut: 'annulee', enseignant_absent: 'confirme' });
  await notifyCancelled(futureIds, '');
  await writeAudit({ actor, action: 'ABSENCE_ENSEIGNANT_DECLAREE', entite: 'absence_enseignant', entiteId: absence.id, metadata: { ...input, seances: seancesIds.length } });
  await notifyN1Department(departement, {
    type: 'absence_enseignant',
    titre: 'Absence enseignant déclarée',
    message: `${nom} déclare une absence du ${input.dateDebut} au ${input.dateFin} (${seancesIds.length} séance(s) concernée(s)). Motif : ${input.motif}`,
    lien: '/absences-enseignants',
  });
  return absence;
}

/** AE-03 : réponse de l'enseignant à une absence présumée. */
export async function respondPresumedAbsence(
  id: string,
  input: { reponse: 'present' | 'regulariser'; motif: string },
  actor: AuthUser,
): Promise<AbsenceEnseignant> {
  const absence = await getAbsence(id);
  if (actor.role !== 'A2' || actor.uid !== absence.enseignantId) {
    throw new HttpError(403, 'Seul l’enseignant concerné peut répondre.');
  }
  if (absence.statut !== 'presumee') throw new HttpError(409, 'Cette absence a déjà été traitée.');
  if (input.reponse === 'regulariser' && !input.motif.trim()) {
    throw new HttpError(422, 'Le motif est obligatoire pour régulariser une absence.');
  }
  const statut = input.reponse === 'present' ? 'annulee' : 'regularisee';
  if (input.reponse === 'present') await flagSessions(absence.seancesIds, { enseignant_absent: null });
  const { data, error } = await supabase
    .from('absences_enseignants')
    .update({ statut, motif: input.motif })
    .eq('id', id)
    .select('*, seances(*)')
    .single();
  if (error) throw new HttpError(500, error.message);
  const updated = mapAbsence(data);
  await writeAudit({ actor, action: input.reponse === 'present' ? 'ABSENCE_ENSEIGNANT_CONTESTEE' : 'ABSENCE_ENSEIGNANT_REGULARISEE', entite: 'absence_enseignant', entiteId: id, metadata: input });
  await notifyN1Department(absence.departement, {
    type: 'absence_enseignant',
    titre: input.reponse === 'present' ? 'Présence confirmée par l’enseignant' : 'Absence régularisée',
    message: `${absence.enseignantNom} — « ${absence.seance?.moduleIntitule || 'séance'} » du ${absence.dateDebut} : ${input.reponse === 'present' ? 'présent (appel non ouvert)' : `motif : ${input.motif}`}.`,
    lien: '/absences-enseignants',
  });
  return updated;
}

/** AE-06 : enseignants du département libres sur toutes les séances concernées. */
export async function listAvailableReplacements(id: string, actor: AuthUser): Promise<UserProfile[]> {
  const absence = await getAbsence(id);
  if (!canManageDepartment(actor, absence.departement)) throw new HttpError(403, 'Action réservée au chef de département.');
  const sessionIds = absence.seancesIds.length ? absence.seancesIds : absence.seanceId ? [absence.seanceId] : [];
  if (!sessionIds.length) return [];
  const { data: targetRows } = await supabase.from('seances').select('*').in('id', sessionIds);
  const targets = (targetRows || []).map(mapSession);
  const days = [...new Set(targets.map((s) => s.jour))];
  const [{ data: teacherRows }, { data: dayRows }] = await Promise.all([
    supabase.from('users').select('*').eq('profil', 'A2').eq('departement', absence.departement),
    supabase.from('seances').select('*').in('jour', days).in('statut', ['brouillon', 'publiee', 'rattrapage']),
  ]);
  const daySessions = (dayRows || []).map(mapSession);
  return (teacherRows || [])
    .map(mapUserProfile)
    .filter((t) => t.id !== absence.enseignantId)
    .filter((t) =>
      targets.every(
        (target) =>
          !daySessions.some(
            (s) => s.id !== target.id && s.enseignantId === t.id && s.jour === target.jour && overlaps(s.creneau, target.creneau),
          ),
      ),
    );
}

/** AE-04 / AE-07 : décision du chef de département, avec remplacement ou rattrapage. */
export async function decideTeacherAbsence(
  id: string,
  input: {
    decision: 'justifiee' | 'injustifiee' | 'levee';
    motif: string;
    action: 'aucune' | 'remplacement' | 'rattrapage';
    remplacantId?: string;
  },
  actor: AuthUser,
): Promise<AbsenceEnseignant> {
  const absence = await getAbsence(id);
  if (!canManageDepartment(actor, absence.departement)) throw new HttpError(403, 'Action réservée au chef de département.');
  if (['justifiee', 'injustifiee', 'levee', 'annulee'].includes(absence.statut)) {
    throw new HttpError(409, 'Cette absence a déjà été traitée.');
  }

  const sessionIds = absence.seancesIds.length ? absence.seancesIds : absence.seanceId ? [absence.seanceId] : [];
  let remplacantNom: string | null = null;
  if (input.decision === 'levee') {
    // AE-03 : absence levée (l'enseignant était là, ou l'absence n'a pas eu lieu) → séance rétablie.
    const { data: rows } = await supabase.from('seances').select('id, statut, replaces_seance_id').in('id', sessionIds.length ? sessionIds : ['__none__']);
    for (const r of rows || []) {
      await supabase
        .from('seances')
        .update({ enseignant_absent: null, ...(r.statut === 'annulee' ? { statut: r.replaces_seance_id ? 'rattrapage' : 'publiee' } : {}) })
        .eq('id', r.id);
    }
    input = { ...input, action: 'aucune' };
  } else if (input.action === 'remplacement') {
    if (!input.remplacantId) throw new HttpError(422, 'Choisissez un remplaçant.');
    if (!sessionIds.length) throw new HttpError(422, 'Aucune séance à remplacer pour cette absence.');
    for (const sessionId of sessionIds) {
      const result = await replaceSessionTeacher(sessionId, input.remplacantId, actor);
      remplacantNom = result.remplacantNom;
    }
  }

  if (input.decision !== 'levee' && input.action !== 'remplacement') {
    // Absence confirmée sans remplaçant : la séance est annulée (à rattraper) et les étudiants prévenus.
    const { data: rows } = await supabase.from('seances').select('id, statut').in('id', sessionIds.length ? sessionIds : ['__none__']);
    const toCancel = (rows || []).filter((r) => r.statut !== 'annulee').map((r) => String(r.id));
    await flagSessions(sessionIds, { enseignant_absent: 'confirme' });
    await flagSessions(toCancel, { statut: 'annulee' });
    await notifyCancelled(toCancel, '');
  }

  const { data, error } = await supabase
    .from('absences_enseignants')
    .update({
      statut: input.decision,
      decision_motif: input.motif,
      decideur_id: actor.uid,
      decided_at: new Date().toISOString(),
      action: input.action,
      remplacant_id: input.action === 'remplacement' ? input.remplacantId : null,
      remplacant_nom: remplacantNom,
    })
    .eq('id', id)
    .select('*, seances(*)')
    .single();
  if (error) throw new HttpError(500, error.message);
  const updated = mapAbsence(data);

  const followUp =
    input.action === 'rattrapage'
      ? ' Proposez un rattrapage depuis votre emploi du temps.'
      : input.action === 'remplacement'
        ? ` Séance(s) confiée(s) à ${remplacantNom}.`
        : '';
  await notifyUser(absence.enseignantId, {
    type: 'absence_enseignant',
    titre: input.decision === 'levee' ? 'Absence levée' : `Absence ${input.decision === 'justifiee' ? 'justifiée' : 'non justifiée'}`,
    message:
      input.decision === 'levee'
        ? `L’absence du ${absence.dateDebut} est levée par le chef de département.${input.motif ? ` ${input.motif}` : ''}`
        : `Votre absence du ${absence.dateDebut} est ${input.decision === 'justifiee' ? 'justifiée' : 'non justifiée'}.${input.motif ? ` ${input.motif}` : ''}${followUp}`,
    lien: input.action === 'rattrapage' ? '/emploi-du-temps' : '/absences-enseignants',
  });
  await writeAudit({
    actor,
    action: 'ABSENCE_ENSEIGNANT_DECIDEE',
    entite: 'absence_enseignant',
    entiteId: id,
    metadata: { ...input, remplacantNom },
  });
  return updated;
}

// ---------------------------------------------------------------------------
// AE-08 : synthèse mensuelle envoyée au doyen (N2)
// ---------------------------------------------------------------------------

async function loadAbsencesForMonth(scope: { faculte?: string; departement?: string }, mois: string): Promise<AbsenceEnseignant[]> {
  const [y, m] = mois.split('-').map(Number);
  const first = `${mois}-01`;
  const next = new Date(y, m, 1);
  const end = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-01`;
  let query = supabase.from('absences_enseignants').select('*').gte('date_debut', first).lt('date_debut', end);
  if (scope.departement) query = query.eq('departement', scope.departement);
  else if (scope.faculte) query = query.eq('faculte', scope.faculte);
  const { data, error } = await query;
  if (error) throw new HttpError(500, error.message);
  return (data || []).map((row) => mapAbsence(row as Record<string, unknown>));
}

export async function getMonthlyTeacherAbsenceReport(actor: AuthUser, mois: string): Promise<MonthlyTeacherAbsenceReport> {
  if (!isValidMonth(mois)) throw new HttpError(422, 'Mois invalide (format AAAA-MM).');
  if (actor.role === 'N1') {
    return buildMonthlyTeacherAbsenceReport(await loadAbsencesForMonth({ departement: actor.departement || '' }, mois), mois, actor.departement || '');
  }
  if (actor.role === 'N2') {
    return buildMonthlyTeacherAbsenceReport(await loadAbsencesForMonth({ faculte: actor.faculte || '' }, mois), mois, actor.faculte || '');
  }
  if (actor.role === 'N3') return buildMonthlyTeacherAbsenceReport(await loadAbsencesForMonth({}, mois), mois, 'Université');
  throw new HttpError(403, 'Synthèse réservée au département, à la faculté et au rectorat.');
}

/** Envoie la synthèse du mois à chaque doyen (N2) : une fois par mois et par doyen. */
export async function sendMonthlyTeacherAbsenceReports(mois: string, faculte?: string): Promise<number> {
  if (!isValidMonth(mois)) return 0;
  let deansQuery = supabase.from('users').select('id, faculte').eq('profil', 'N2');
  if (faculte) deansQuery = deansQuery.eq('faculte', faculte);
  const { data: deans, error } = await deansQuery;
  if (error) throw new HttpError(500, error.message);
  const dedupKey = `synthese_absences_enseignants_${mois}`;
  let sent = 0;
  for (const dean of deans || []) {
    const uid = String(dean.id);
    const faculte = String(dean.faculte || '');
    const { data: already } = await supabase.from('notifications').select('id').eq('user_id', uid).eq('dedup_key', dedupKey).maybeSingle();
    if (already) continue;
    const report = buildMonthlyTeacherAbsenceReport(await loadAbsencesForMonth({ faculte }, mois), mois, faculte);
    const t = report.totaux;
    await notifyUser(
      uid,
      {
        type: 'absence_enseignant',
        titre: 'Synthèse mensuelle des absences d’enseignants',
        message: `Mois ${mois} : ${t.absences} absence(s) d’enseignants, ${t.confirmees} confirmée(s), ${t.enAttente} en attente, ${t.remplacees} remplacée(s).`,
        lien: `/absences-enseignants?synthese=${mois}`,
      },
      dedupKey,
    );
    emailUser(uid, {
      subject: `Synthèse mensuelle des absences d’enseignants — ${mois}`,
      heading: 'Absences des enseignants du mois',
      message: `Voici la synthèse des absences d’enseignants de votre faculté pour ${mois} : ${t.absences} absence(s) (${t.seances} séance(s)), ${t.confirmees} confirmée(s), ${t.levees} levée(s), ${t.enAttente} en attente de décision, ${t.remplacees} remplacée(s) et ${t.rattrapees} rattrapée(s).`,
      details: [
        ...report.departements.map((d) => `${d.departement} : ${d.absences} absence(s), ${d.confirmees} confirmée(s), ${d.enAttente} en attente`),
        ...report.enseignants.slice(0, 10).map((e) => `${e.enseignantNom} (${e.departement}) : ${e.absences} absence(s)`),
      ],
      actionLabel: 'Voir la synthèse',
      actionPath: `/absences-enseignants?synthese=${mois}`,
    });
    sent += 1;
  }
  return sent;
}

/** AE-08 : au premier passage de chaque mois, la synthèse du mois écoulé part aux doyens. */
export function startMonthlyReportLoop(intervalMs = 60 * 60_000): void {
  const tick = () => {
    sendMonthlyTeacherAbsenceReports(previousMonth(new Date())).catch((error) => {
      console.warn('[absences] synthèse mensuelle impossible :', error instanceof Error ? error.message : error);
    });
  };
  setTimeout(tick, 15_000);
  setInterval(tick, intervalMs).unref();
}
