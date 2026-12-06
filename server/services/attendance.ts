import { randomUUID } from 'node:crypto';
import type { AuthUser } from '../auth.js';
import type {
  Group,
  Justification,
  JustificationStatus,
  Presence,
  PresenceStatus,
  Session,
} from '../../shared/types.js';
import { mapJustification, mapPresence, supabase } from '../supabase.js';
import { canRecordAttendance, canReadSession } from '../rbac.js';
import { HttpError } from '../utils.js';
import { writeAudit } from './audit.js';
import { notifyN1Department, notifyUser } from './notifications.js';
import { checkThresholdForStudent } from './rates.js';
import {
  getGroup,
  getModule,
  getSectionGroupIdsForGroup,
  getSession,
} from './sessions.js';
import { parseSubgroup, studentsOfSubgroup } from '../../shared/timetable.js';
import { listDebtStudentsForSession } from './dettes.js';

export interface RosterStudent {
  id: string;
  nom: string;
  presence: Presence | null;
}

/**
 * Attendance is always scoped to the exact group carried by the session.
 * A CM may be displayed section-wide in the timetable, but its call sheet and
 * QR audience must remain the assigned group so students from sibling groups
 * cannot submit or be counted in the roll call.
 */
export async function getAttendanceGroup(session: Session): Promise<Group> {
  const group = await getGroup(session.groupeId);
  // RG-21 : les étudiants endettés qui suivent ce module avec ce groupe figurent sur la liste d'appel.
  const sectionGroupIds = session.type === 'CM' ? await getSectionGroupIdsForGroup(session.groupeId) : [];
  const debtors = await listDebtStudentsForSession(session, sectionGroupIds);
  // E-11 : un TP de sous-groupe n'appelle que la moitié du groupe concernée.
  const own = studentsOfSubgroup(group.etudiants, parseSubgroup(session.groupeLibelle));
  const known = new Set(own.map((s) => s.id));
  const extra = debtors.filter((s) => !known.has(s.id));
  return { ...group, etudiants: [...own, ...extra] };
}

/** RG-14 : l'appel est considéré ouvert dès que l'enseignant affiche la liste ou le QR. */
export async function markAttendanceOpened(session: Session, actor: AuthUser): Promise<void> {
  if (actor.role !== 'A2' || actor.uid !== session.enseignantId) return;
  try {
    await supabase
      .from('seances')
      .update({ appel_ouvert_at: new Date().toISOString() })
      .eq('id', session.id)
      .is('appel_ouvert_at', null);
  } catch {
    // Colonne absente tant que la migration 0015 n'est pas appliquée : sans effet.
  }
}

export async function getRoster(
  sessionId: string,
  actor: AuthUser,
): Promise<{ session: Session; group: Group; students: RosterStudent[] }> {
  const session = await getSession(sessionId);
  if (!canReadSession(actor, session)) {
    throw new HttpError(403, 'Accès à cette séance non autorisé.');
  }
  const group = await getAttendanceGroup(session);
  await markAttendanceOpened(session, actor);
  const { data: presenceRows, error } = await supabase
    .from('presences')
    .select('*')
    .eq('seance_id', sessionId);
  if (error) throw new HttpError(500, error.message);

  const byStudent = new Map(
    (presenceRows || []).map((row) => {
      const p = mapPresence(row);
      return [p.etudiantId, p];
    }),
  );

  return {
    session,
    group,
    students: group.etudiants.map((student) => ({
      ...student,
      presence: byStudent.get(student.id) || null,
    })),
  };
}

export async function saveAttendance(
  sessionId: string,
  records: { etudiantId: string; statut: PresenceStatus }[],
  actor: AuthUser,
): Promise<{ saved: number }> {
  const session = await getSession(sessionId);
  if (!canRecordAttendance(actor, session)) {
    throw new HttpError(403, 'Seul l’enseignant titulaire de la séance peut faire l’appel.');
  }
  if (session.statut === 'brouillon') {
    throw new HttpError(409, 'La séance doit être publiée avant l’appel.');
  }
  if (session.appelClosAt) {
    throw new HttpError(409, 'L’appel est clôturé : les présences ne sont plus modifiables.');
  }
  const group = await getAttendanceGroup(session);
  const allowed = new Set(group.etudiants.map((student) => student.id));
  const seen = new Set<string>();
  for (const record of records) {
    if (!allowed.has(record.etudiantId) || seen.has(record.etudiantId)) {
      throw new HttpError(422, 'Étudiant hors du groupe ou doublon dans l’appel.');
    }
    seen.add(record.etudiantId);
  }

  const { data: existingRows, error: fetchError } = await supabase
    .from('presences')
    .select('*')
    .eq('seance_id', sessionId);
  if (fetchError) throw new HttpError(500, fetchError.message);

  const pendingQr = new Set(
    (existingRows || [])
      .map(mapPresence)
      .filter((presence) => presence.mode === 'qr' && presence.validation === 'en_attente')
      .map((presence) => presence.etudiantId),
  );

  const byStudent = new Map(group.etudiants.map((student) => [student.id, student]));
  const now = new Date().toISOString();
  const upserts = [];
  for (const record of records) {
    // QR requests are a separate decision: the web save must not silently validate them.
    if (pendingQr.has(record.etudiantId)) continue;
    const student = byStudent.get(record.etudiantId);
    upserts.push({
      id: `${sessionId}_${record.etudiantId}`,
      seance_id: sessionId,
      etudiant_id: record.etudiantId,
      etudiant_nom: student?.nom || 'Étudiant',
      statut: record.statut,
      mode: 'web',
      validation: 'validee',
      horodatage: now,
      module_id: session.moduleId,
      groupe_id: session.groupeId,
      enseignant_id: session.enseignantId,
      departement: session.departement,
      faculte: session.faculte,
    });
  }

  if (upserts.length > 0) {
    const { error } = await supabase
      .from('presences')
      .upsert(upserts, { onConflict: 'id' });
    if (error) throw new HttpError(500, error.message);
  }

  await writeAudit({
    actor,
    action: 'APPEL_ENREGISTRE',
    entite: 'seance',
    entiteId: sessionId,
    metadata: { count: upserts.length, skippedPendingQr: pendingQr.size },
  });
  return { saved: upserts.length };
}

export async function closeAttendance(
  sessionId: string,
  actor: AuthUser,
): Promise<{ absent: number }> {
  const session = await getSession(sessionId);
  if (!canRecordAttendance(actor, session)) {
    throw new HttpError(403, 'Seul l’enseignant titulaire de la séance peut clôturer l’appel.');
  }
  if (session.statut === 'brouillon') {
    throw new HttpError(409, 'La séance doit être publiée avant la clôture.');
  }
  if (session.appelClosAt) {
    throw new HttpError(409, 'L’appel est déjà clôturé.');
  }
  const group = await getAttendanceGroup(session);
  const { data: presenceRows, error: fetchError } = await supabase
    .from('presences')
    .select('*')
    .eq('seance_id', sessionId);
  if (fetchError) throw new HttpError(500, fetchError.message);

  const existing = new Map(
    (presenceRows || []).map((row) => {
      const p = mapPresence(row);
      return [p.etudiantId, p];
    }),
  );

  const now = new Date().toISOString();
  const audienceIds = new Set(group.etudiants.map((student) => student.id));
  const pendingScans = [...existing.values()].filter(
    (presence) =>
      presence.validation === 'en_attente' && audienceIds.has(presence.etudiantId),
  );
  const orphanPendingScans = [...existing.values()].filter(
    (presence) =>
      presence.validation === 'en_attente' && !audienceIds.has(presence.etudiantId),
  );

  if (orphanPendingScans.length > 0) {
    // Legacy scans submitted before the exact-group rule, or by a student who
    // has since left the group, must not block closure forever.
    const { error: cleanupError } = await supabase
      .from('presences')
      .delete()
      .in(
        'id',
        orphanPendingScans.map((presence) => presence.id),
      );
    if (cleanupError) throw new HttpError(500, cleanupError.message);
    await writeAudit({
      actor,
      action: 'QR_SCAN_HORS_GROUPE_SUPPRIME',
      entite: 'seance',
      entiteId: sessionId,
      metadata: {
        count: orphanPendingScans.length,
        etudiantIds: orphanPendingScans.map((presence) => presence.etudiantId),
      },
    });
  }

  if (pendingScans.length > 0) {
    throw new HttpError(
      409,
      `${pendingScans.length} scan(s) QR en attente. Validez ou refusez-les avant de clôturer.`,
      { pending: pendingScans.map((presence) => presence.etudiantNom) },
    );
  }

  const missing: { id: string; nom: string }[] = [];
  const missingRows = [];
  for (const student of group.etudiants) {
    if (!existing.has(student.id)) {
      missing.push(student);
      missingRows.push({
        id: `${sessionId}_${student.id}`,
        seance_id: sessionId,
        etudiant_id: student.id,
        etudiant_nom: student.nom,
        statut: 'absent',
        mode: 'web',
        horodatage: now,
        module_id: session.moduleId,
        groupe_id: session.groupeId,
        enseignant_id: session.enseignantId,
        departement: session.departement,
        faculte: session.faculte,
      });
    }
  }

  if (missingRows.length > 0) {
    const { error: insertError } = await supabase
      .from('presences')
      .upsert(missingRows, { onConflict: 'id', ignoreDuplicates: true });
    if (insertError) throw new HttpError(500, insertError.message);
  }

  const { error: closeError } = await supabase
    .from('seances')
    .update({ appel_clos_at: now })
    .eq('id', sessionId);
  if (closeError) throw new HttpError(500, closeError.message);

  const absentStudents = group.etudiants.filter((student) => {
    const presence = existing.get(student.id);
    return missing.some((m) => m.id === student.id) || presence?.statut === 'absent';
  });

  for (const student of absentStudents) {
    await checkThresholdForStudent({
      studentId: student.id,
      studentName: student.nom,
      moduleId: session.moduleId,
      groupId: session.groupeId,
      actor,
    });
  }

  await writeAudit({
    actor,
    action: 'APPEL_CLOTURE',
    entite: 'seance',
    entiteId: sessionId,
    metadata: { absents: absentStudents.length, ajoutes: missing.length },
  });
  return { absent: absentStudents.length };
}

export async function submitJustification(params: {
  presenceId: string;
  actor: AuthUser;
  fichier: string;
  fichierNom: string;
}): Promise<Justification> {
  const { presenceId, actor, fichier, fichierNom } = params;
  const { data: presenceRow, error: presenceError } = await supabase
    .from('presences')
    .select('*')
    .eq('id', presenceId)
    .maybeSingle();
  if (presenceError) throw new HttpError(500, presenceError.message);
  if (!presenceRow) throw new HttpError(404, 'Absence introuvable.');
  const presence = mapPresence(presenceRow);
  if (actor.role !== 'A1' || presence.etudiantId !== actor.uid) {
    throw new HttpError(403, 'Vous ne pouvez justifier que vos propres absences.');
  }
  if (presence.statut !== 'absent') {
    throw new HttpError(422, 'Cette présence n’est pas une absence.');
  }

  const { data: existingRows } = await supabase
    .from('justificatifs')
    .select('id, statut')
    .eq('presence_id', presenceId)
    .in('statut', ['en_attente', 'accepte'])
    .limit(1);
  if (existingRows?.length) {
    throw new HttpError(409, 'Un justificatif est déjà en attente ou accepté pour cette absence.');
  }

  const [session, module] = await Promise.all([
    getSession(presence.seanceId),
    getModule(presence.moduleId),
  ]);
  const group = await getAttendanceGroup(session);
  const student = group.etudiants.find((s) => s.id === actor.uid);
  const now = new Date().toISOString();
  const justification: Justification = {
    id: `JUST-${randomUUID()}`,
    presenceId,
    seanceId: presence.seanceId,
    etudiantId: actor.uid,
    etudiantNom: student?.nom || presence.etudiantNom,
    moduleId: presence.moduleId,
    moduleIntitule: module.intitule,
    fichier,
    fichierNom,
    statut: 'en_attente',
    motif: '',
    validateurId: null,
    submittedAt: now,
    decidedAt: null,
    departement: session.departement,
    faculte: session.faculte,
    enseignantId: session.enseignantId,
    seanceDate: session.jour,
  };

  const { error: insertError } = await supabase.from('justificatifs').insert({
    id: justification.id,
    presence_id: justification.presenceId,
    seance_id: justification.seanceId,
    etudiant_id: justification.etudiantId,
    etudiant_nom: justification.etudiantNom,
    module_id: justification.moduleId,
    module_intitule: justification.moduleIntitule,
    fichier: justification.fichier,
    fichier_nom: justification.fichierNom,
    statut: justification.statut,
    motif: justification.motif,
    validateur_id: null,
    submitted_at: justification.submittedAt,
    decided_at: null,
    departement: justification.departement,
    faculte: justification.faculte,
    enseignant_id: justification.enseignantId,
    seance_date: justification.seanceDate,
  });
  if (insertError) {
    if (insertError.code === '23505') {
      throw new HttpError(409, 'Un justificatif est déjà en attente ou accepté pour cette absence.');
    }
    throw new HttpError(500, insertError.message);
  }

  await notifyN1Department(session.departement, {
    type: 'justificatif',
    titre: 'Nouveau justificatif',
    message: `${justification.etudiantNom} a déposé un justificatif pour ${module.intitule}.`,
    lien: '/justificatifs',
  });
  await writeAudit({
    actor,
    action: 'JUSTIFICATIF_DEPOSE',
    entite: 'justificatif',
    entiteId: justification.id,
    metadata: { presenceId, moduleId: module.id },
  });
  return justification;
}

export async function listJustifications(
  actor: AuthUser,
  statut?: JustificationStatus,
): Promise<Justification[]> {
  if (!['N1', 'N2', 'N3'].includes(actor.role)) {
    throw new HttpError(403, 'Accès non autorisé aux justificatifs.');
  }
  let query = supabase
    .from('justificatifs')
    .select('*')
    .order('submitted_at', { ascending: false });

  if (actor.role === 'N1') {
    if (!actor.departement) throw new HttpError(403, 'Département non configuré.');
    query = query.eq('departement', actor.departement);
  } else if (actor.role === 'N2') {
    if (!actor.faculte) throw new HttpError(403, 'Faculté non configurée.');
    query = query.eq('faculte', actor.faculte);
  }
  if (statut) query = query.eq('statut', statut);

  const { data, error } = await query;
  if (error) throw new HttpError(500, error.message);
  return (data || []).map(mapJustification);
}

export async function decideJustification(params: {
  id: string;
  actor: AuthUser;
  statut: Exclude<JustificationStatus, 'en_attente'>;
  motif: string;
}): Promise<Justification> {
  const { id, actor, statut, motif } = params;
  if (actor.role !== 'N1' || !actor.departement) {
    throw new HttpError(403, 'Seul le chef de département peut valider un justificatif.');
  }
  if (statut === 'refuse' && !motif.trim()) {
    throw new HttpError(422, 'Un motif est obligatoire en cas de refus.');
  }

  const current = await getJustification(id);
  if (current.departement !== actor.departement) {
    throw new HttpError(403, 'Justificatif hors de votre département.');
  }
  if (current.statut !== 'en_attente') {
    throw new HttpError(409, 'Ce justificatif a déjà été traité.');
  }

  const now = new Date().toISOString();
  const { data: updatedRow, error: updateError } = await supabase
    .from('justificatifs')
    .update({
      statut,
      motif: motif.trim(),
      validateur_id: actor.uid,
      decided_at: now,
    })
    .eq('id', id)
    .eq('statut', 'en_attente')
    .select('*')
    .single();
  if (updateError) throw new HttpError(500, updateError.message);
  const updated = mapJustification(updatedRow);

  await notifyUser(current.etudiantId, {
    type: 'justificatif',
    titre: statut === 'accepte' ? 'Justificatif accepté' : 'Justificatif refusé',
    message:
      statut === 'accepte'
        ? `Votre justificatif pour ${current.moduleIntitule} a été accepté.`
        : `Votre justificatif pour ${current.moduleIntitule} a été refusé. Motif : ${motif}`,
    lien: '/mes-absences',
  });

  if (statut === 'refuse') {
    const { data: presenceRow } = await supabase
      .from('presences')
      .select('groupe_id')
      .eq('id', current.presenceId)
      .maybeSingle();
    const groupId = presenceRow?.groupe_id ? String(presenceRow.groupe_id) : '';
    if (groupId) {
      await checkThresholdForStudent({
        studentId: current.etudiantId,
        studentName: current.etudiantNom,
        moduleId: current.moduleId,
        groupId,
        actor,
      });
    }
  }

  await writeAudit({
    actor,
    action: statut === 'accepte' ? 'JUSTIFICATIF_ACCEPTE' : 'JUSTIFICATIF_REFUSE',
    entite: 'justificatif',
    entiteId: id,
    metadata: { etudiantId: current.etudiantId, moduleId: current.moduleId, motif },
  });
  return updated;
}

export async function getJustification(id: string): Promise<Justification> {
  const { data, error } = await supabase
    .from('justificatifs')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new HttpError(500, error.message);
  if (!data) throw new HttpError(404, 'Justificatif introuvable.');
  return mapJustification(data);
}
