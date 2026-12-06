import type { AuthUser } from '../auth.js';
import type {
  AbsenceDashboard,
  GroupAttendanceReport,
  GroupAttendanceReportRow,
  Justification,
  Module,
  Presence,
  RateSummary,
  Session,
  StudentAbsenceView,
} from '../../shared/types.js';
import {
  fetchAllRows,
  mapGroup,
  mapJustification,
  mapModule,
  mapPresence,
  mapSession,
  supabase,
} from '../supabase.js';
import { canManageDepartment } from '../rbac.js';
import { HttpError, sessionEnd } from '../utils.js';
import { countModuleAbsences, moduleGroups } from '../rateCount.js';
import { absenceLevel } from '../../shared/thresholds.js';
import { writeAudit } from './audit.js';
import { notifyN1Department, notifyUser } from './notifications.js';
import { emailUser, longDate } from './mailer.js';

async function getModuleOrNull(moduleId: string): Promise<Module | null> {
  const { data } = await supabase
    .from('modules')
    .select('*')
    .eq('id', moduleId)
    .maybeSingle();
  return data ? mapModule(data) : null;
}

export async function computeRateSummary(
  studentId: string,
  moduleId: string,
  groupId?: string,
  fallbackGroupIds: string[] = [],
): Promise<RateSummary | null> {
  const module = await getModuleOrNull(moduleId);
  if (!module) return null;

  const [{ data: presencesRows }, { data: justificationsRows }] = await Promise.all([
    supabase
      .from('presences')
      .select('*')
      .eq('etudiant_id', studentId)
      .eq('module_id', moduleId),
    supabase
      .from('justificatifs')
      .select('*')
      .eq('etudiant_id', studentId)
      .eq('module_id', moduleId),
  ]);
  const presences = (presencesRows || []).map(mapPresence);
  const groups = moduleGroups(presences, groupId, fallbackGroupIds);
  if (!groups.length) {
    return {
      moduleId,
      moduleIntitule: module.intitule,
      seuil: module.seuilAbsences,
      comptee: module.absencesComptees,
      preavis: false,
      seancesTenues: 0,
      absences: 0,
      absencesJustifiees: 0,
      absencesInjustifiees: 0,
      taux: 0,
      tauxInjustifie: 0,
      alerte: false,
    };
  }

  const { data: sessionsRows } = await supabase
    .from('seances')
    .select('*')
    .eq('module_id', moduleId)
    .in('groupe_id', groups);

  const acceptedPresenceIds = new Set(
    (justificationsRows || [])
      .map(mapJustification)
      .filter((j) => j.statut === 'accepte')
      .map((j) => j.presenceId),
  );

  const { seancesTenues, absences, absencesJustifiees } = countModuleAbsences({
    sessions: (sessionsRows || []).map(mapSession),
    presences,
    acceptedPresenceIds,
    module,
    groups,
    now: new Date(),
  });
  const absencesInjustifiees = absences - absencesJustifiees;
  const taux = seancesTenues ? absences / seancesTenues : 0;
  const tauxInjustifie = seancesTenues ? absencesInjustifiees / seancesTenues : 0;

  // RG-12 : le seuil est le nombre d'absences injustifiées autorisées (5 par défaut).
  // À la dernière absence autorisée (5e) : préavis ; au-delà (6e) : alerte.
  // RG-11 : une matière non comptée ne déclenche ni préavis ni alerte.
  const seuil = module.seuilAbsences;
  const comptee = module.absencesComptees;
  const level = absenceLevel(absencesInjustifiees, seuil, comptee);
  const alerte = level === 'alerte';
  const preavis = level === 'preavis';
  return {
    moduleId,
    moduleIntitule: module.intitule,
    seuil,
    comptee,
    seancesTenues,
    absences,
    absencesJustifiees,
    absencesInjustifiees,
    taux,
    tauxInjustifie,
    alerte,
    preavis,
  };
}

export async function checkThresholdForStudent(params: {
  studentId: string;
  studentName: string;
  moduleId: string;
  groupId: string;
  actor?: AuthUser;
}): Promise<RateSummary | null> {
  const { studentId, studentName, moduleId, groupId, actor } = params;
  const summary = await computeRateSummary(studentId, moduleId, groupId);
  if (!summary) return summary;

  if (summary.preavis) {
    await notifyUser(
      studentId,
      {
        type: 'preavis',
        titre: 'Préavis d’absentéisme',
        message: `Vous avez atteint ${summary.absencesInjustifiees} absences injustifiées en ${summary.moduleIntitule}, le maximum autorisé. À la prochaine absence non justifiée, le chef de département sera alerté.`,
        lien: '/mes-absences',
      },
      // P-05 : une seule fois par matière.
      `preavis_${moduleId}`,
    );
    return summary;
  }
  if (!summary.alerte) return summary;

  const module = await getModuleOrNull(moduleId);
  if (!module) return summary;

  const notificationId = `seuil_${moduleId}`;
  const { data: existingNotif } = await supabase
    .from('notifications')
    .select('id')
    .eq('user_id', studentId)
    .eq('dedup_key', notificationId)
    .maybeSingle();
  if (existingNotif) return summary;

  const count = summary.absencesInjustifiees;
  const threshold = summary.seuil;
  await notifyUser(
    studentId,
    {
      type: 'seuil',
      titre: 'Seuil d’absentéisme dépassé',
      message: `Vous avez ${count} absences injustifiées en ${summary.moduleIntitule} (maximum autorisé : ${threshold}). Déposez un justificatif si vous en avez un.`,
      lien: '/mes-absences',
    },
    notificationId,
  );

  emailUser(studentId, {
    subject: `Alerte d’absentéisme — ${summary.moduleIntitule}`,
    heading: 'Vous avez dépassé le seuil d’absences autorisé',
    message: `Vous avez ${count} absences non justifiées en ${summary.moduleIntitule} alors que le maximum autorisé est de ${threshold}. Le chef de département est informé ; vous risquez l’exclusion de l’examen. Si vous avez un justificatif, déposez-le dans les 3 jours ouvrés suivant la séance.`,
    actionLabel: 'Voir mes absences',
    actionPath: '/mes-absences',
  });
  await notifyN1Department(
    module.departement,
    {
      type: 'seuil',
      titre: 'Alerte absentéisme',
      message: `${studentName} dépasse le seuil en ${summary.moduleIntitule} : ${count} absences injustifiées (maximum autorisé : ${threshold}).`,
      lien: '/justificatifs',
    },
    `seuil_${studentId}_${moduleId}`,
  );

  if (actor) {
    await writeAudit({
      actor,
      action: 'SEUIL_ABSENCE_DEPASSE',
      entite: 'etudiant',
      entiteId: studentId,
      metadata: { moduleId, taux: summary.tauxInjustifie, seuil: summary.seuil },
    });
  }
  return summary;
}

export async function getStudentAbsenceDashboard(
  studentId: string,
  moduleIds: string[],
  groupIds: string[],
): Promise<AbsenceDashboard> {
  const summaries: RateSummary[] = [];
  for (const moduleId of moduleIds) {
    const summary = await computeRateSummary(studentId, moduleId, undefined, groupIds);
    if (summary) summaries.push(summary);
  }

  const [{ data: presencesRows }, { data: justificationsRows }] = await Promise.all([
    supabase
      .from('presences')
      .select('*')
      .eq('etudiant_id', studentId)
      .eq('statut', 'absent'),
    supabase
      .from('justificatifs')
      .select('*')
      .eq('etudiant_id', studentId)
      .order('submitted_at', { ascending: false }),
  ]);

  const justifications = (justificationsRows || []).map(mapJustification);
  const byPresence = new Map<string, Justification>();
  for (const justification of justifications) {
    if (!byPresence.has(justification.presenceId)) {
      byPresence.set(justification.presenceId, justification);
    }
  }

  const absences: Presence[] = (presencesRows || []).map(mapPresence);
  const sessionIds = [...new Set(absences.map((presence) => presence.seanceId))];
  const sessions = new Map<string, Session>();
  if (sessionIds.length) {
    const { data: sessionRows } = await supabase
      .from('seances')
      .select('*')
      .in('id', sessionIds);
    for (const row of sessionRows || []) {
      const session = mapSession(row);
      sessions.set(session.id, session);
    }
  }

  const views: StudentAbsenceView[] = absences
    .map((presence) => ({
      presence,
      session: sessions.get(presence.seanceId) || null,
      justification: byPresence.get(presence.id) || null,
    }))
    .sort((a, b) => {
      const da = a.session?.jour || '';
      const db = b.session?.jour || '';
      return da < db ? 1 : -1;
    });

  return { summaries, absences: views };
}

export async function updateModuleThreshold(
  moduleId: string,
  seuilAbsence: number,
  actor: AuthUser,
): Promise<Module> {
  const mod = await getModuleOrNull(moduleId);
  if (!mod) throw new HttpError(404, 'Module introuvable.');
  if (!canManageDepartment(actor, mod.departement)) {
    throw new HttpError(403, 'Seul le chef de département peut configurer le seuil d’un module de son département.');
  }

  const { data, error } = await supabase
    .from('modules')
    .update({ seuil_absence: seuilAbsence })
    .eq('id', moduleId)
    .select('*')
    .single();
  if (error) throw new HttpError(500, error.message);

  await writeAudit({
    actor,
    action: 'SEUIL_MODULE_MODIFIE',
    entite: 'module',
    entiteId: moduleId,
    metadata: { ancienSeuil: mod.seuilAbsence, nouveauSeuil: seuilAbsence },
  });

  return mapModule(data);
}

export async function getGroupAttendanceReport(
  groupId: string,
  moduleId: string | undefined,
  actor: AuthUser,
): Promise<GroupAttendanceReport> {
  if (!['N1', 'N2', 'N3', 'A2'].includes(actor.role)) {
    throw new HttpError(403, 'Rapport d’assiduité réservé aux enseignants et responsables.');
  }

  const { data: groupRow, error: groupErr } = await supabase
    .from('groupes')
    .select('*, groupe_etudiants(etudiant_id, etudiant_nom, ordre)')
    .eq('id', groupId)
    .maybeSingle();
  if (groupErr) throw new HttpError(500, groupErr.message);
  if (!groupRow) throw new HttpError(404, 'Groupe introuvable.');

  const members = Array.isArray(groupRow.groupe_etudiants)
    ? (groupRow.groupe_etudiants as Record<string, unknown>[])
    : [];
  const group = mapGroup(groupRow, members);

  if (actor.role === 'N1' && actor.departement !== group.departement) {
    throw new HttpError(403, 'Groupe hors de votre département.');
  }
  if (actor.role === 'N2' && actor.faculte !== group.faculte) {
    throw new HttpError(403, 'Groupe hors de votre faculté.');
  }
  if (actor.role === 'A2' && moduleId && !(actor.moduleIds || []).includes(moduleId)) {
    throw new HttpError(403, 'Module non enseigné.');
  }

  let mod: Module | null = null;
  if (moduleId) {
    mod = await getModuleOrNull(moduleId);
    if (!mod) throw new HttpError(404, 'Module introuvable.');
  }

  // Pagination : un groupe dépasse vite 1 000 présences / séances sur un semestre (limite PostgREST).
  const [sessionRows, justRows] = await Promise.all([
    fetchAllRows((from, to) => {
      let query = supabase.from('seances').select('*').eq('groupe_id', groupId);
      if (moduleId) query = query.eq('module_id', moduleId);
      return query.order('id').range(from, to);
    }),
    fetchAllRows((from, to) => {
      let query = supabase.from('justificatifs').select('presence_id').eq('statut', 'accepte').eq('departement', group.departement);
      if (moduleId) query = query.eq('module_id', moduleId);
      return query.order('presence_id').range(from, to);
    }),
  ]);

  const now = new Date();
  const heldSessions = (sessionRows || [])
    .map(mapSession)
    .filter(
      (s) =>
        s.groupeId === groupId &&
        (s.statut === 'publiee' || s.statut === 'rattrapage') &&
        (s.type !== 'CM' || !mod || mod.compterAbsencesCm) &&
        (sessionEnd(s) <= now || Boolean(s.appelClosAt)),
    );
  const heldIds = new Set(heldSessions.map((s) => s.id));
  const acceptedPresenceIds = new Set((justRows || []).map((r) => String(r.presence_id)));

  let presenceRows: Record<string, unknown>[] = [];
  if (heldIds.size > 0) {
    const ids = [...heldIds];
    // Lots de 150 séances pour garder des URL courtes, chaque lot paginé.
    for (let i = 0; i < ids.length; i += 150) {
      const chunk = ids.slice(i, i + 150);
      presenceRows.push(
        ...(await fetchAllRows((from, to) =>
          supabase.from('presences').select('*').in('seance_id', chunk).order('id').range(from, to),
        )),
      );
    }
  }

  const byStudent = new Map<string, Presence[]>();
  for (const row of presenceRows || []) {
    const p = mapPresence(row);
    if (!heldIds.has(p.seanceId)) continue;
    const list = byStudent.get(p.etudiantId) || [];
    list.push(p);
    byStudent.set(p.etudiantId, list);
  }

  const seuil = mod?.seuilAbsences ?? 5;
  const comptee = mod ? mod.absencesComptees : true;
  const seancesTenues = heldIds.size;

  const rows: GroupAttendanceReportRow[] = group.etudiants.map((student) => {
    const list = byStudent.get(student.id) || [];
    const absents = list.filter((p) => p.statut === 'absent');
    const presents = list.filter((p) => p.statut === 'present').length;
    const justifiees = absents.filter((p) => acceptedPresenceIds.has(p.id)).length;
    const injustifiees = absents.length - justifiees;
    const taux = seancesTenues ? absents.length / seancesTenues : 0;
    const tauxInjustifie = seancesTenues ? injustifiees / seancesTenues : 0;
    return {
      etudiantId: student.id,
      etudiantNom: student.nom,
      seancesTenues,
      presents,
      absents: absents.length,
      justifiees,
      injustifiees,
      taux,
      tauxInjustifie,
      seuil,
      alerte: absenceLevel(injustifiees, seuil, comptee) === 'alerte',
    };
  });

  return {
    groupId: group.id,
    groupLibelle: group.libelle,
    departement: group.departement,
    moduleId: mod?.id || null,
    moduleIntitule: mod?.intitule || 'Tous les modules du groupe',
    generatedAt: new Date().toISOString(),
    rows,
  };
}

export function buildGroupAttendanceCsv(report: GroupAttendanceReport): string {
  const escape = (val: string | number) => `"${String(val).replace(/"/g, '""')}"`;
  const header = [
    'ID Étudiant',
    'Nom',
    'Séances tenues',
    'Présences',
    'Absences totales',
    'Justifiées',
    'Injustifiées',
    'Taux global (%)',
    'Taux injustifié (%)',
    'Seuil (absences)',
    'Statut',
  ].join(';');
  const lines = report.rows.map((r) =>
    [
      escape(r.etudiantId),
      escape(r.etudiantNom),
      r.seancesTenues,
      r.presents,
      r.absents,
      r.justifiees,
      r.injustifiees,
      Math.round(r.taux * 100),
      Math.round(r.tauxInjustifie * 100),
      r.seuil,
      escape(r.alerte ? 'SEUIL DÉPASSÉ' : 'Conforme'),
    ].join(';'),
  );
  return `\uFEFF${[header, ...lines].join('\r\n')}`;
}
