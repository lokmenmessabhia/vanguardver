import type { AuthUser } from '../auth.js';
import type {
  DetteOption,
  Group,
  InscriptionDette,
  Session,
  SessionType,
  TimeSlot,
} from '../../shared/types.js';
import type { ConflictDetail } from '../../shared/timetable.js';
import { getSectionKey } from '../../shared/timetable.js';
import { mapGroup, mapModule, mapSession, supabase } from '../supabase.js';
import { canManageDepartment, canReadDepartment } from '../rbac.js';
import { HttpError, overlaps } from '../utils.js';
import { writeAudit } from './audit.js';
import { notifyN1Department, notifyUser } from './notifications.js';

function isMissingRelation(error: { message?: string; code?: string } | null): boolean {
  if (!error) return false;
  return error.code === '42P01' || error.code === 'PGRST205' || /does not exist|Could not find the table/i.test(error.message || '');
}

export function mapDette(row: Record<string, unknown>): InscriptionDette {
  return {
    id: String(row.id),
    etudiantId: String(row.etudiant_id),
    etudiantNom: String(row.etudiant_nom),
    groupeOrigineId: String(row.groupe_origine_id),
    moduleId: String(row.module_id),
    moduleIntitule: String(row.module_intitule),
    groupeDetteId: row.groupe_dette_id ? String(row.groupe_dette_id) : null,
    statut: row.statut as InscriptionDette['statut'],
    departement: String(row.departement),
    faculte: String(row.faculte),
    createdAt: String(row.created_at),
    chosenAt: row.chosen_at ? String(row.chosen_at) : null,
  };
}

/** Inscriptions confirmées (groupe de dette choisi) — utilisées par la détection de conflits E-03. */
export async function loadActiveDebts(): Promise<InscriptionDette[]> {
  const { data, error } = await supabase
    .from('inscriptions_dettes')
    .select('*')
    .eq('statut', 'inscrit');
  if (error) {
    if (isMissingRelation(error)) return [];
    throw new HttpError(500, error.message);
  }
  return (data || []).map(mapDette);
}

export { evaluateDebtConflicts } from '../scheduling.js';

async function loadGroups(departement?: string): Promise<Group[]> {
  let query = supabase.from('groupes').select('*, groupe_etudiants(etudiant_id, etudiant_nom, ordre)');
  if (departement) query = query.eq('departement', departement);
  const { data, error } = await query;
  if (error) throw new HttpError(500, error.message);
  return (data || []).map((row) =>
    mapGroup(row, Array.isArray(row.groupe_etudiants) ? (row.groupe_etudiants as Record<string, unknown>[]) : []),
  );
}

export async function listDettes(actor: AuthUser): Promise<InscriptionDette[]> {
  let query = supabase.from('inscriptions_dettes').select('*').order('created_at', { ascending: false });
  if (actor.role === 'A1') query = query.eq('etudiant_id', actor.uid);
  else if (actor.role === 'N1') query = query.eq('departement', actor.departement || '');
  else if (actor.role === 'N2') query = query.eq('faculte', actor.faculte || '');
  else if (actor.role !== 'N3') throw new HttpError(403, 'Accès réservé.');
  const { data, error } = await query;
  if (error) throw new HttpError(500, error.message);
  return (data || []).map(mapDette);
}

export async function createDette(
  input: { etudiantId: string; moduleId: string },
  actor: AuthUser,
): Promise<InscriptionDette> {
  if (!canManageDepartment(actor, actor.departement)) {
    throw new HttpError(403, 'Seul le chef de département inscrit un étudiant en dette.');
  }
  const { data: modRow, error: modError } = await supabase
    .from('modules')
    .select('*')
    .eq('id', input.moduleId)
    .maybeSingle();
  if (modError) throw new HttpError(500, modError.message);
  if (!modRow) throw new HttpError(404, 'Module introuvable.');
  const mod = mapModule(modRow);
  if (mod.departement !== actor.departement) throw new HttpError(403, 'Module hors de votre département.');

  const { data: memberRows, error: memberError } = await supabase
    .from('groupe_etudiants')
    .select('groupe_id, etudiant_nom, groupes!inner(departement, niveau, specialite)')
    .eq('etudiant_id', input.etudiantId);
  if (memberError) throw new HttpError(500, memberError.message);
  const membership = (memberRows || []).find((row) => {
    const g = row.groupes as unknown as { departement: string };
    return g?.departement === actor.departement;
  });
  if (!membership) throw new HttpError(404, 'Étudiant introuvable dans votre département.');
  const homeGroup = membership.groupes as unknown as { niveau: string; specialite: string };
  if (homeGroup.niveau === mod.niveau && homeGroup.specialite === mod.specialite) {
    throw new HttpError(422, 'Ce module fait déjà partie du cursus de l’étudiant : ce n’est pas une dette.');
  }

  const { data, error } = await supabase
    .from('inscriptions_dettes')
    .insert({
      etudiant_id: input.etudiantId,
      etudiant_nom: String(membership.etudiant_nom),
      groupe_origine_id: String(membership.groupe_id),
      module_id: mod.id,
      module_intitule: mod.intitule,
      statut: 'a_choisir',
      departement: mod.departement,
      faculte: mod.faculte,
      created_by: actor.uid,
    })
    .select('*')
    .single();
  if (error) {
    if (error.code === '23505') throw new HttpError(409, 'Cet étudiant est déjà inscrit en dette sur ce module.');
    throw new HttpError(500, error.message);
  }
  const dette = mapDette(data);
  await writeAudit({ actor, action: 'DETTE_INSCRITE', entite: 'inscription_dette', entiteId: dette.id, metadata: { ...input } });
  await notifyUser(dette.etudiantId, {
    type: 'dette',
    titre: 'Module en dette à planifier',
    message: `Vous êtes inscrit(e) en dette en « ${dette.moduleIntitule} ». Choisissez un groupe compatible avec votre emploi du temps.`,
    lien: '/dettes',
  });
  return dette;
}

export async function deleteDette(id: string, actor: AuthUser): Promise<void> {
  const { data, error } = await supabase.from('inscriptions_dettes').select('*').eq('id', id).maybeSingle();
  if (error) throw new HttpError(500, error.message);
  if (!data) throw new HttpError(404, 'Inscription introuvable.');
  const dette = mapDette(data);
  if (!canManageDepartment(actor, dette.departement)) throw new HttpError(403, 'Action réservée au chef de département.');
  const { error: delError } = await supabase.from('inscriptions_dettes').delete().eq('id', id);
  if (delError) throw new HttpError(500, delError.message);
  await writeAudit({ actor, action: 'DETTE_SUPPRIMEE', entite: 'inscription_dette', entiteId: id });
}

async function getDette(id: string): Promise<InscriptionDette> {
  const { data, error } = await supabase.from('inscriptions_dettes').select('*').eq('id', id).maybeSingle();
  if (error) throw new HttpError(500, error.message);
  if (!data) throw new HttpError(404, 'Inscription introuvable.');
  return mapDette(data);
}

/** Groupes candidats pour suivre le module en dette, avec compatibilité vis-à-vis de l'EDT de l'étudiant. */
export async function getDetteOptions(id: string, actor: AuthUser, semestre: string): Promise<DetteOption[]> {
  const dette = await getDette(id);
  const allowed =
    (actor.role === 'A1' && actor.uid === dette.etudiantId) ||
    canReadDepartment(actor, dette.departement, dette.faculte);
  if (!allowed) throw new HttpError(403, 'Accès refusé.');

  const [{ data: modRow }, groups, { data: sessionRows, error: sessError }, otherDebts] = await Promise.all([
    supabase.from('modules').select('*').eq('id', dette.moduleId).single(),
    loadGroups(dette.departement),
    supabase
      .from('seances')
      .select('*')
      .eq('semestre', semestre)
      .eq('departement', dette.departement)
      .in('statut', ['publiee', 'rattrapage']),
    supabase.from('inscriptions_dettes').select('*').eq('etudiant_id', dette.etudiantId).eq('statut', 'inscrit'),
  ]);
  if (sessError) throw new HttpError(500, sessError.message);
  const mod = mapModule(modRow as Record<string, unknown>);
  const sessions = (sessionRows || []).map(mapSession);
  const sectionMap = new Map(groups.map((g) => [g.id, getSectionKey(g)]));
  const sectionOf = (gid: string) => sectionMap.get(gid);
  const attends = (gid: string, s: Session) =>
    s.groupeId === gid || (s.type === 'CM' && sectionOf(s.groupeId) === sectionOf(gid));

  // EDT personnel de l'étudiant : groupe d'origine + autres dettes déjà choisies.
  const personal = sessions.filter((s) => attends(dette.groupeOrigineId, s));
  for (const row of otherDebts.data || []) {
    const other = mapDette(row);
    if (other.id === dette.id || !other.groupeDetteId) continue;
    personal.push(...sessions.filter((s) => s.moduleId === other.moduleId && attends(other.groupeDetteId!, s)));
  }

  const candidates = groups.filter(
    (g) => g.niveau === mod.niveau && g.specialite === mod.specialite && g.departement === mod.departement,
  );
  return candidates.map((group) => {
    const groupSessions = sessions
      .filter((s) => s.moduleId === dette.moduleId && attends(group.id, s))
      .sort((a, b) => (a.jour + a.creneau.debut).localeCompare(b.jour + b.creneau.debut));
    const conflits: string[] = [];
    for (const s of groupSessions) {
      const clash = personal.find((p) => p.jour === s.jour && overlaps(p.creneau, s.creneau));
      if (clash) {
        const label = `${s.type} du ${s.jour} ${s.creneau.debut}–${s.creneau.fin} chevauche « ${clash.moduleIntitule} »`;
        if (!conflits.includes(label)) conflits.push(label);
      }
    }
    // On n'affiche qu'une semaine type pour rester lisible.
    const firstWeek = groupSessions.length ? groupSessions[0].jour : '';
    const weekEnd = firstWeek ? new Date(new Date(`${firstWeek}T12:00:00Z`).getTime() + 6 * 86_400_000).toISOString().slice(0, 10) : '';
    return {
      groupeId: group.id,
      groupeLibelle: group.libelle,
      seances: groupSessions.filter((s) => s.jour >= firstWeek && s.jour <= weekEnd),
      compatible: groupSessions.length > 0 && conflits.length === 0,
      conflits: conflits.slice(0, 5),
    };
  });
}

export async function chooseDetteGroup(
  id: string,
  groupeId: string,
  actor: AuthUser,
  semestre: string,
): Promise<InscriptionDette> {
  const dette = await getDette(id);
  const isOwner = actor.role === 'A1' && actor.uid === dette.etudiantId;
  if (!isOwner && !canManageDepartment(actor, dette.departement)) {
    throw new HttpError(403, 'Seul l’étudiant concerné ou le chef de département peut choisir le groupe.');
  }
  const options = await getDetteOptions(id, actor, semestre);
  const option = options.find((o) => o.groupeId === groupeId);
  if (!option) throw new HttpError(422, 'Ce groupe ne suit pas ce module.');
  if (!option.compatible) {
    throw new HttpError(409, 'Ce groupe est incompatible avec votre emploi du temps.', {
      conflicts: option.conflits.map((message) => ({ type: 'endette', message, seanceId: '' })),
    });
  }
  const { data, error } = await supabase
    .from('inscriptions_dettes')
    .update({ groupe_dette_id: groupeId, statut: 'inscrit', chosen_at: new Date().toISOString() })
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw new HttpError(500, error.message);
  const updated = mapDette(data);
  await writeAudit({
    actor,
    action: 'DETTE_GROUPE_CHOISI',
    entite: 'inscription_dette',
    entiteId: id,
    metadata: { groupeId, moduleId: dette.moduleId },
  });
  await notifyN1Department(updated.departement, {
    type: 'dette',
    titre: 'Choix de groupe d’un étudiant endetté',
    message: `${updated.etudiantNom} suivra « ${updated.moduleIntitule} » avec ${option.groupeLibelle}.`,
    lien: '/dettes',
  });
  return updated;
}

/** Séances supplémentaires qu'un étudiant suit au titre de ses dettes (pour son EDT). */
export async function listDebtSessionsForStudent(studentId: string, semestre: string): Promise<Session[]> {
  const { data, error } = await supabase
    .from('inscriptions_dettes')
    .select('*')
    .eq('etudiant_id', studentId)
    .eq('statut', 'inscrit');
  if (error) {
    if (isMissingRelation(error)) return [];
    throw new HttpError(500, error.message);
  }
  const debts = (data || []).map(mapDette).filter((d) => d.groupeDetteId);
  if (!debts.length) return [];
  const groups = await loadGroups();
  const sectionMap = new Map(groups.map((g) => [g.id, getSectionKey(g)]));
  const result: Session[] = [];
  for (const debt of debts) {
    const sectionGroups = groups
      .filter((g) => sectionMap.get(g.id) === sectionMap.get(debt.groupeDetteId!))
      .map((g) => g.id);
    const { data: rows, error: sessError } = await supabase
      .from('seances')
      .select('*')
      .eq('semestre', semestre)
      .eq('module_id', debt.moduleId)
      .in('groupe_id', sectionGroups)
      .neq('statut', 'brouillon');
    if (sessError) throw new HttpError(500, sessError.message);
    for (const s of (rows || []).map(mapSession)) {
      if (s.groupeId === debt.groupeDetteId || s.type === 'CM') result.push(s);
    }
  }
  return result;
}

/** Étudiants endettés qui suivent une séance donnée (ajoutés à la liste d'appel). */
export async function listDebtStudentsForSession(session: Session, sectionGroupIds: string[]): Promise<{ id: string; nom: string }[]> {
  const targetGroups = session.type === 'CM' ? sectionGroupIds : [session.groupeId];
  const { data, error } = await supabase
    .from('inscriptions_dettes')
    .select('etudiant_id, etudiant_nom, groupe_dette_id')
    .eq('module_id', session.moduleId)
    .eq('statut', 'inscrit')
    .in('groupe_dette_id', targetGroups.length ? targetGroups : ['__none__']);
  if (error) {
    if (isMissingRelation(error)) return [];
    throw new HttpError(500, error.message);
  }
  return (data || []).map((row) => ({ id: String(row.etudiant_id), nom: `${String(row.etudiant_nom)} (dette)` }));
}

/** Liste des étudiants du département (pour le formulaire d'inscription en dette). */
export async function listDepartmentStudents(actor: AuthUser): Promise<{ id: string; nom: string; groupeId: string; groupeLibelle: string }[]> {
  if (!canManageDepartment(actor, actor.departement)) throw new HttpError(403, 'Action réservée au chef de département.');
  const groups = await loadGroups(actor.departement);
  return groups.flatMap((g) =>
    g.etudiants.map((s) => ({ id: s.id, nom: s.nom, groupeId: g.id, groupeLibelle: g.libelle })),
  );
}
