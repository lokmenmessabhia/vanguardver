import { randomUUID } from 'node:crypto';
import type { AuthUser } from '../auth.js';
import type {
  Group,
  Module,
  RattrapageRequest,
  Room,
  Session,
  SessionType,
} from '../../shared/types.js';
import {
  buildWeeklySessionId,
  DEFAULT_SEMESTER_WEEKS,
  evaluateSessionConflicts,
  formatSectionLabel,
  getSectionKey,
  isStudyDayIso,
  parseSubgroup,
  studentsOfSubgroup,
  parseWeeklySessionId,
  subgroupLabel,
  type ConflictDetail,
} from '../../shared/timetable.js';
import {
  mapGroup,
  mapModule,
  mapRoom,
  mapSession,
  supabase,
} from '../supabase.js';
import { canManageDepartment } from '../rbac.js';
import {
  addDaysIso,
  diffDaysIso,
  HttpError,
  minutesToTime,
  toMinutes,
} from '../utils.js';
import { writeAudit } from './audit.js';
import { notifyN1Department, notifyUser } from './notifications.js';
import { getResilienceStatus } from './resilience.js';
import { emailUser, longDate } from './mailer.js';
import {
  assertRoomAttributed,
  loadCalendarContext,
  loadGrilles,
  resolveSlotForDate,
  type CalendarContext,
} from './settings.js';
import { evaluateDebtConflicts, listDebtSessionsForStudent, loadActiveDebts } from './dettes.js';

export interface SessionInput {
  moduleId: string;
  type: SessionType;
  groupeId?: string;
  sectionKey?: string;
  enseignantId: string;
  salleCode: string;
  jour: string;
  creneau: { debut: string; fin: string };
  semestre: string;
  recurrence?: 'hebdomadaire' | 'ponctuelle' | 'quinzaine';
  weeks?: number;
  scope?: 'single' | 'series';
  /**
   * E-11 : sous-groupe de TP (A ou B). « AB » = alternance : même créneau chaque semaine pour
   * l'enseignant, sous-groupe A les semaines paires de la série, B les autres (création seulement).
   */
  sousGroupe?: 'A' | 'B' | 'AB';
}

export type Conflict = ConflictDetail;

export interface SlotSuggestion {
  jour: string;
  creneau: { debut: string; fin: string };
}

const SUGGESTION_DAYS = 14;
const SUGGESTION_DAY_START = 8 * 60;
const SUGGESTION_DAY_END = 18 * 60 + 30;
const SUGGESTION_STEP = 30;
const STUDY_DAY_ERROR =
  'Les séances ne peuvent être programmées que du dimanche au jeudi (pas de cours le vendredi ni le samedi).';

function assertStudyDay(jour: string): void {
  if (!isStudyDayIso(jour)) {
    throw new HttpError(422, STUDY_DAY_ERROR);
  }
}

export async function getSession(id: string): Promise<Session> {
  const { data, error } = await supabase
    .from('seances')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new HttpError(500, error.message);
  if (!data) throw new HttpError(404, 'Séance introuvable.');
  return mapSession(data);
}

export async function getModule(id: string): Promise<Module> {
  const { data, error } = await supabase
    .from('modules')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new HttpError(500, error.message);
  if (!data) throw new HttpError(404, 'Module introuvable.');
  return mapModule(data);
}

export async function getGroup(id: string): Promise<Group> {
  const { data, error } = await supabase
    .from('groupes')
    .select('*, groupe_etudiants(etudiant_id, etudiant_nom, ordre)')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new HttpError(500, error.message);
  if (!data) throw new HttpError(404, 'Groupe introuvable.');
  const members = Array.isArray(data.groupe_etudiants)
    ? (data.groupe_etudiants as Record<string, unknown>[])
    : [];
  return mapGroup(data, members);
}

export async function getRoom(code: string): Promise<Room> {
  const { data, error } = await supabase
    .from('salles')
    .select('*')
    .eq('code', code)
    .maybeSingle();
  if (error) throw new HttpError(500, error.message);
  if (!data) throw new HttpError(404, 'Salle introuvable.');
  return mapRoom(data);
}

export async function checkRoomAvailability(
  code: string,
): Promise<{ room: Room; degraded: boolean }> {
  const room = await getRoom(code);
  const { r13Degraded } = getResilienceStatus();
  if (room.statut === 'maintenance') {
    throw new HttpError(409, `Salle ${room.code} indisponible : maintenance en cours (R13).`, {
      type: 'salle',
      room,
    });
  }
  return { room, degraded: r13Degraded };
}

interface GroupSectionMaps {
  groups: Group[];
  groupById: Map<string, Group>;
  groupSectionMap: Map<string, { sectionKey: string; sectionLabel: string }>;
  sectionGroupIds: Map<string, string[]>;
}

export async function loadGroupSectionMaps(departement?: string): Promise<GroupSectionMaps> {
  let query = supabase.from('groupes').select('*');
  if (departement) query = query.eq('departement', departement);
  const { data, error } = await query;
  if (error) throw new HttpError(500, error.message);

  const groups = (data || []).map((row) => mapGroup(row));
  const groupById = new Map<string, Group>();
  const groupSectionMap = new Map<string, { sectionKey: string; sectionLabel: string }>();
  const sectionGroupIds = new Map<string, string[]>();

  for (const group of groups) {
    groupById.set(group.id, group);
    const sectionKey = getSectionKey(group);
    const sectionLabel = formatSectionLabel(group);
    groupSectionMap.set(group.id, { sectionKey, sectionLabel });
    const list = sectionGroupIds.get(sectionKey) || [];
    list.push(group.id);
    sectionGroupIds.set(sectionKey, list);
  }
  for (const list of sectionGroupIds.values()) {
    list.sort((a, b) => a.localeCompare(b));
  }
  return { groups, groupById, groupSectionMap, sectionGroupIds };
}

export function attachSectionMetadata(
  session: Session,
  maps: Pick<GroupSectionMaps, 'groupById' | 'sectionGroupIds'>,
): Session {
  const group = maps.groupById.get(session.groupeId);
  const parsed = parseWeeklySessionId(session.id);
  if (!group) {
    return {
      ...session,
      isWeekly: Boolean(parsed),
      seriesId: parsed?.seriesId,
    };
  }
  const sectionKey = getSectionKey(group);
  const sectionLabel = formatSectionLabel(group);
  const groupIds = maps.sectionGroupIds.get(sectionKey) || [session.groupeId];
  return {
    ...session,
    groupeLibelle: session.type === 'CM' ? sectionLabel : session.groupeLibelle,
    section: group.section,
    sectionKey,
    sectionLabel,
    sectionGroupIds: groupIds,
    isWeekly: Boolean(parsed),
    seriesId: parsed?.seriesId,
  };
}

export async function enrichSessionsWithSections(sessions: Session[]): Promise<Session[]> {
  if (!sessions.length) return [];
  const maps = await loadGroupSectionMaps();
  return sessions.map((session) => attachSectionMetadata(session, maps));
}

export async function getSectionGroupIdsForGroup(groupId: string): Promise<string[]> {
  const group = await getGroup(groupId);
  const { data, error } = await supabase
    .from('groupes')
    .select('id')
    .eq('departement', group.departement)
    .eq('specialite', group.specialite)
    .eq('niveau', group.niveau)
    .eq('section', group.section);
  if (error) throw new HttpError(500, error.message);
  return (data || []).map((row) => String(row.id));
}

export async function getSessionAudienceGroup(session: Session): Promise<Group> {
  const primary = await getGroup(session.groupeId);
  if (session.type !== 'CM') return primary;

  const { data, error } = await supabase
    .from('groupes')
    .select('*, groupe_etudiants(etudiant_id, etudiant_nom, ordre)')
    .eq('departement', primary.departement)
    .eq('specialite', primary.specialite)
    .eq('niveau', primary.niveau)
    .eq('section', primary.section)
    .order('id', { ascending: true });
  if (error) throw new HttpError(500, error.message);

  const sectionGroups = (data || []).map((row) => {
    const members = Array.isArray(row.groupe_etudiants)
      ? (row.groupe_etudiants as Record<string, unknown>[])
      : [];
    return mapGroup(row, members);
  });

  const seen = new Set<string>();
  const mergedStudents = [];
  for (const grp of sectionGroups) {
    for (const student of grp.etudiants) {
      if (seen.has(student.id)) continue;
      seen.add(student.id);
      mergedStudents.push(student);
    }
  }

  return {
    ...primary,
    libelle: formatSectionLabel(primary),
    etudiants: mergedStudents,
  };
}

export async function listSessionsForActor(
  actor: AuthUser,
  semestre: string,
): Promise<Session[]> {
  let query = supabase
    .from('seances')
    .select('*')
    .eq('semestre', semestre)
    .order('jour', { ascending: true })
    .order('heure_debut', { ascending: true });

  let studentSectionGroupIds: Set<string> | null = null;
  const studentGroupIds = new Set(actor.groupeIds || []);

  if (actor.role === 'A1') {
    if (!studentGroupIds.size) return [];
    const maps = await loadGroupSectionMaps();
    const sectionKeys = new Set<string>();
    for (const gid of studentGroupIds) {
      const info = maps.groupSectionMap.get(gid);
      if (info) sectionKeys.add(info.sectionKey);
    }
    const expanded = new Set<string>(studentGroupIds);
    for (const sk of sectionKeys) {
      for (const gid of maps.sectionGroupIds.get(sk) || []) {
        expanded.add(gid);
      }
    }
    studentSectionGroupIds = expanded;
    query = query.in('groupe_id', [...expanded]).neq('statut', 'brouillon');
  } else if (actor.role === 'A2') {
    query = query.eq('enseignant_id', actor.uid).neq('statut', 'brouillon');
  } else if (actor.role === 'N1') {
    query = query.eq('departement', actor.departement || '');
  } else if (actor.role === 'N2') {
    query = query.eq('faculte', actor.faculte || '').neq('statut', 'brouillon');
  } else if (actor.role === 'A3' || actor.role === 'N3') {
    query = query.neq('statut', 'brouillon');
  }

  const { data, error } = await query;
  if (error) throw new HttpError(500, error.message);

  let sessions = (data || []).map(mapSession);
  if (actor.role === 'A1' && studentSectionGroupIds) {
    sessions = sessions.filter(
      (s) => s.type === 'CM' || studentGroupIds.has(s.groupeId),
    );
    // E-11 : un TP de sous-groupe (A ou B, alternance A/B comprise) n'apparaît qu'à la moitié du groupe concernée.
    const subgroupGroupIds = [...new Set(sessions.filter((s) => s.type === 'TP' && parseSubgroup(s.groupeLibelle)).map((s) => s.groupeId))];
    if (subgroupGroupIds.length) {
      const halves = new Map<string, Set<'A' | 'B'>>();
      for (const gid of subgroupGroupIds) {
        const group = await getGroup(gid).catch(() => null);
        if (!group) continue;
        const mine = new Set<'A' | 'B'>();
        if (studentsOfSubgroup(group.etudiants, 'A').some((e) => e.id === actor.uid)) mine.add('A');
        if (studentsOfSubgroup(group.etudiants, 'B').some((e) => e.id === actor.uid)) mine.add('B');
        halves.set(gid, mine);
      }
      sessions = sessions.filter((s) => {
        const sub = s.type === 'TP' ? parseSubgroup(s.groupeLibelle) : undefined;
        const mine = sub ? halves.get(s.groupeId) : undefined;
        return !sub || !mine || !mine.size || mine.has(sub);
      });
    }
    // RG-21 : séances suivies au titre d'un module en dette.
    const debtSessions = await listDebtSessionsForStudent(actor.uid, semestre);
    const known = new Set(sessions.map((s) => s.id));
    for (const s of debtSessions) {
      if (!known.has(s.id)) sessions.push(s);
    }
    sessions.sort((a, b) => (a.jour + a.creneau.debut).localeCompare(b.jour + b.creneau.debut));
  }
  return enrichSessionsWithSections(sessions);
}

async function loadSemesterActiveSessions(semestre: string): Promise<Session[]> {
  const { data, error } = await supabase
    .from('seances')
    .select('*')
    .eq('semestre', semestre)
    .in('statut', ['brouillon', 'publiee', 'rattrapage']);
  if (error) throw new HttpError(500, error.message);
  return (data || []).map(mapSession);
}

export async function checkSessionConflicts(
  candidate: {
    type: SessionType;
    groupeId: string;
    enseignantId: string;
    salleCode: string;
    jour: string;
    creneau: { debut: string; fin: string };
    semestre: string;
    sectionKey?: string;
  },
  excludeId?: string,
): Promise<Conflict[]> {
  const [{ data, error }, maps] = await Promise.all([
    supabase
      .from('seances')
      .select('*')
      .eq('semestre', candidate.semestre)
      .eq('jour', candidate.jour)
      .in('statut', ['brouillon', 'publiee', 'rattrapage']),
    loadGroupSectionMaps(),
  ]);
  if (error) throw new HttpError(500, error.message);

  const existing = (data || []).map(mapSession);
  return evaluateSessionConflicts({
    candidate: {
      type: candidate.type,
      groupeId: candidate.groupeId,
      enseignantId: candidate.enseignantId,
      salleCode: candidate.salleCode,
      jour: candidate.jour,
      creneau: candidate.creneau,
      sectionKey: candidate.sectionKey,
    },
    existing,
    groupSectionMap: maps.groupSectionMap,
    excludeIds: excludeId ? new Set([excludeId]) : undefined,
  });
}

function buildSuggestionsFromBooked(params: {
  candidate: {
    type: SessionType;
    groupeId: string;
    enseignantId: string;
    salleCode: string;
    jour: string;
    creneau: { debut: string; fin: string };
    sectionKey?: string;
  };
  booked: Session[];
  groupSectionMap: Map<string, { sectionKey: string; sectionLabel: string }>;
  excludeIds?: Set<string>;
  weeksCount?: number;
  limit?: number;
}): SlotSuggestion[] {
  const {
    candidate,
    booked,
    groupSectionMap,
    excludeIds,
    weeksCount = 1,
    limit = 4,
  } = params;

  const duration = Math.max(
    SUGGESTION_STEP,
    toMinutes(candidate.creneau.fin) - toMinutes(candidate.creneau.debut),
  );
  const stepCount = Math.ceil(duration / SUGGESTION_STEP) * SUGGESTION_STEP;
  const suggestions: SlotSuggestion[] = [];

  for (let offset = 0; offset <= SUGGESTION_DAYS && suggestions.length < limit; offset += 1) {
    const jour = addDaysIso(candidate.jour, offset);
    if (!isStudyDayIso(jour)) continue;

    const targetDates = Array.from({ length: weeksCount }, (_, w) => addDaysIso(jour, w * 7));
    let dayCount = 0;
    let start = SUGGESTION_DAY_START;

    while (
      start + duration <= SUGGESTION_DAY_END &&
      dayCount < 2 &&
      suggestions.length < limit
    ) {
      const creneau = { debut: minutesToTime(start), fin: minutesToTime(start + duration) };
      const hasConflict = targetDates.some(
        (d) =>
          evaluateSessionConflicts({
            candidate: {
              type: candidate.type,
              groupeId: candidate.groupeId,
              enseignantId: candidate.enseignantId,
              salleCode: candidate.salleCode,
              jour: d,
              creneau,
              sectionKey: candidate.sectionKey,
            },
            existing: booked,
            groupSectionMap,
            excludeIds,
          }).length > 0,
      );
      if (hasConflict) {
        start += SUGGESTION_STEP;
        continue;
      }
      suggestions.push({ jour, creneau });
      dayCount += 1;
      start += stepCount;
    }
  }

  return suggestions;
}

/**
 * Finds conflict-free slots on Sun–Thu study days by shifting
 * the time on the candidate day and the following two weeks.
 */
export async function suggestConflictFreeSlots(
  candidate: SessionInput & { groupeId: string },
  excludeId?: string,
  limit = 4,
): Promise<SlotSuggestion[]> {
  const [booked, maps] = await Promise.all([
    loadSemesterActiveSessions(candidate.semestre),
    loadGroupSectionMaps(),
  ]);
  return buildSuggestionsFromBooked({
    candidate,
    booked,
    groupSectionMap: maps.groupSectionMap,
    excludeIds: excludeId ? new Set([excludeId]) : undefined,
    weeksCount: candidate.recurrence === 'hebdomadaire' ? candidate.weeks || DEFAULT_SEMESTER_WEEKS : 1,
    limit,
  });
}

async function getTeacher(teacherId: string) {
  const { data, error } = await supabase
    .from('users')
    .select('id, nom, profil, departement')
    .eq('id', teacherId)
    .maybeSingle();
  if (error) throw new HttpError(500, error.message);
  if (!data) throw new HttpError(404, 'Enseignant introuvable.');
  return data as { id: string; nom: string; profil: string; departement: string };
}

async function resolveTargetGroupAndSection(params: {
  type: SessionType;
  groupeId?: string;
  sectionKey?: string;
  department: string;
}): Promise<{
  group: Group;
  sectionKey: string;
  sectionLabel: string;
  displayGroupLabel: string;
  maps: GroupSectionMaps;
}> {
  const { type, groupeId, sectionKey, department } = params;
  const maps = await loadGroupSectionMaps();

  if (type === 'CM') {
    let resolvedSectionKey = sectionKey;
    let primaryGroup: Group | undefined;

    if (groupeId) {
      primaryGroup = maps.groupById.get(groupeId);
      if (!primaryGroup) throw new HttpError(404, 'Groupe introuvable.');
      resolvedSectionKey = getSectionKey(primaryGroup);
    }

    if (!resolvedSectionKey) {
      throw new HttpError(422, 'La section est obligatoire pour un cours (CM).');
    }

    const groupIds = maps.sectionGroupIds.get(resolvedSectionKey) || [];
    if (!groupIds.length) {
      throw new HttpError(404, 'Section introuvable.');
    }
    const canonicalGroup = maps.groupById.get(groupIds[0])!;
    if (canonicalGroup.departement !== department) {
      throw new HttpError(403, 'Section hors de votre département.');
    }
    const label = formatSectionLabel(canonicalGroup);
    return {
      group: canonicalGroup,
      sectionKey: resolvedSectionKey,
      sectionLabel: label,
      displayGroupLabel: label,
      maps,
    };
  }

  if (!groupeId) {
    throw new HttpError(422, 'Le groupe est obligatoire pour un TD ou un TP.');
  }
  const group = maps.groupById.get(groupeId);
  if (!group) throw new HttpError(404, 'Groupe introuvable.');
  if (group.departement !== department) {
    throw new HttpError(403, 'Groupe hors de votre département.');
  }
  return {
    group,
    sectionKey: getSectionKey(group),
    sectionLabel: formatSectionLabel(group),
    displayGroupLabel: group.libelle,
    maps,
  };
}

function toDbSessionRow(session: Session) {
  return {
    id: session.id,
    module_id: session.moduleId,
    type: session.type,
    groupe_id: session.groupeId,
    enseignant_id: session.enseignantId,
    salle_code: session.salleCode,
    jour: session.jour,
    heure_debut: session.creneau.debut,
    heure_fin: session.creneau.fin,
    semestre: session.semestre,
    statut: session.statut,
    departement: session.departement,
    faculte: session.faculte,
    module_intitule: session.moduleIntitule,
    groupe_libelle: session.groupeLibelle,
    enseignant_nom: session.enseignantNom,
    salle_libelle: session.salleLibelle,
    created_at: session.createdAt,
  };
}


// ---------------------------------------------------------------------------
// Contrôles de placement complémentaires (CDC v2.0)
// ---------------------------------------------------------------------------

const ROOM_TYPE_LABEL: Record<string, string> = { amphi: 'amphi', td: 'salle de TD', tp: 'salle de TP', labo: 'laboratoire' };

async function audienceGroupIds(type: SessionType, groupeId: string, maps: GroupSectionMaps): Promise<string[]> {
  if (type !== 'CM') return [groupeId];
  const key = maps.groupSectionMap.get(groupeId)?.sectionKey;
  return (key && maps.sectionGroupIds.get(key)) || [groupeId];
}

async function enrolmentOf(groupIds: string[]): Promise<number> {
  const { count } = await supabase
    .from('groupe_etudiants')
    .select('etudiant_id', { count: 'exact', head: true })
    .in('groupe_id', groupIds);
  return count || 0;
}

/**
 * Contrôles bloquants RG-06 (EMD de la section) et RG-07 (capacité et type de salle),
 * avertissements non bloquants RG-08 (étudiants endettés, charge journalière, créneaux
 * déclarés indisponibles dans les vœux).
 */
export async function checkPlacement(params: {
  moduleId: string;
  type: SessionType;
  groupeId: string;
  enseignantId: string;
  room: Room;
  dates: { jour: string; creneau: { debut: string; fin: string } }[];
  booked: Session[];
  maps: GroupSectionMaps;
  excludeIds?: Set<string>;
}): Promise<{ conflicts: Conflict[]; warnings: string[] }> {
  const { moduleId, type, groupeId, enseignantId, room, dates, booked, maps, excludeIds } = params;
  const conflicts: Conflict[] = [];
  const warnings: string[] = [];
  const groupIds = await audienceGroupIds(type, groupeId, maps);
  const enrolment = await enrolmentOf(groupIds);
  const firstDay = dates[0]?.jour || '';

  // RG-07 : capacité et type de salle.
  if (enrolment > room.capacite) {
    conflicts.push({
      type: 'capacite',
      message: `RG-07 Capacité : ${room.code} compte ${room.capacite} places pour ${enrolment} étudiants.`,
      seanceId: '',
      salleCode: room.code,
      jour: firstDay,
    });
  }
  const roomType = room.type || 'td';
  const typeOk = type === 'CM' ? roomType === 'amphi' || roomType === 'td' : type === 'TD' ? roomType === 'td' : roomType === 'tp' || roomType === 'labo';
  if (!typeOk) {
    const expected = type === 'CM' ? 'un amphi ou une grande salle' : type === 'TD' ? 'une salle de TD' : 'une salle de TP ou un laboratoire';
    conflicts.push({
      type: 'type_salle',
      message: `RG-07 Type de salle : un ${type} demande ${expected} ; ${room.code} est un(e) ${ROOM_TYPE_LABEL[roomType]}.`,
      seanceId: '',
      salleCode: room.code,
      jour: firstDay,
    });
  }

  // RG-06 / RG-05 / RG-04 : un EMD bloque toute la section, sa salle et ses surveillants.
  const { data: emdRows, error: emdError } = await supabase
    .from('emds')
    .select('id, module_intitule, jour, heure_debut, heure_fin, groupe_ids, salles, surveillants')
    .in('jour', [...new Set(dates.map((d) => d.jour))])
    .neq('statut', 'annulee');
  if (!emdError) {
    for (const d of dates) {
      for (const e of emdRows || []) {
        if (String(e.jour) !== d.jour) continue;
        const slot = { debut: String(e.heure_debut).slice(0, 5), fin: String(e.heure_fin).slice(0, 5) };
        if (!(toMinutes(d.creneau.debut) < toMinutes(slot.fin) && toMinutes(slot.debut) < toMinutes(d.creneau.fin))) continue;
        const label = `l’EMD « ${e.module_intitule} » (${d.jour}, ${slot.debut}–${slot.fin})`;
        if (((e.groupe_ids as string[]) || []).some((g) => groupIds.includes(g))) {
          conflicts.push({ type: 'emd', message: `RG-06 Conflit groupe : la section passe ${label}.`, seanceId: String(e.id), jour: d.jour, creneau: slot });
        }
        if (((e.salles as string[]) || []).includes(room.code)) {
          conflicts.push({ type: 'salle', message: `RG-05 Conflit salle : ${room.code} est réservée pour ${label}.`, seanceId: String(e.id), jour: d.jour, creneau: slot });
        }
        if (((e.surveillants as string[]) || []).includes(enseignantId)) {
          conflicts.push({ type: 'enseignant', message: `RG-04 Conflit enseignant : il surveille ${label}.`, seanceId: String(e.id), jour: d.jour, creneau: slot });
        }
      }
    }
  }

  // RG-08 / RG-21 : chevauchements des étudiants endettés (avertissement).
  const debts = await loadActiveDebts();
  const debtMessages = new Set<string>();
  for (const d of dates) {
    for (const c of evaluateDebtConflicts({
      candidate: { moduleId, type, groupeId, jour: d.jour, creneau: d.creneau, sectionKey: maps.groupSectionMap.get(groupeId)?.sectionKey },
      existing: booked,
      debts,
      sectionOf: (gid) => maps.groupSectionMap.get(gid)?.sectionKey,
      excludeIds,
    })) {
      debtMessages.add(c.message.replace(/\s*\(\d{4}-\d{2}-\d{2}\)/, ''));
    }
  }
  for (const m of debtMessages) warnings.push(`RG-21 ${m}`);

  // RG-08 : plus de 4 séances le même jour pour l'enseignant, plus de 5 pour un groupe.
  const firstDate = dates[0];
  if (firstDate) {
    const sameDay = booked.filter((b) => b.jour === firstDate.jour && !excludeIds?.has(b.id) && b.statut !== 'annulee');
    const teacherCount = sameDay.filter((b) => b.enseignantId === enseignantId).length + 1;
    if (teacherCount > 4) warnings.push(`RG-08 L’enseignant aurait ${teacherCount} séances ce jour-là (plus de 4).`);
    for (const gid of groupIds) {
      const groupCount = sameDay.filter((b) => b.groupeId === gid || (b.type === 'CM' && maps.groupSectionMap.get(b.groupeId)?.sectionKey === maps.groupSectionMap.get(gid)?.sectionKey)).length + 1;
      if (groupCount > 5) {
        warnings.push(`RG-08 Le groupe ${gid} aurait ${groupCount} séances ce jour-là (plus de 5).`);
        break;
      }
    }
  }

  // RG-08 / V-07 : créneau déclaré indisponible dans la fiche de vœux de l'enseignant.
  const { data: voeuRows } = await supabase
    .from('voeux')
    .select('indisponibles, created_at')
    .eq('enseignant_id', enseignantId)
    .order('created_at', { ascending: false })
    .limit(1);
  const indispo = Array.isArray(voeuRows?.[0]?.indisponibles) ? (voeuRows![0].indisponibles as { jour: number; debut: string; fin: string }[]) : [];
  for (const d of dates.slice(0, 1)) {
    const weekday = new Date(`${d.jour}T12:00:00Z`).getUTCDay();
    const hit = indispo.find((u) => Number(u.jour) === weekday && toMinutes(d.creneau.debut) < toMinutes(u.fin) && toMinutes(u.debut) < toMinutes(d.creneau.fin));
    if (hit) warnings.push(`RG-08 Créneau déclaré indisponible par l’enseignant dans sa fiche de vœux (${hit.debut}–${hit.fin}).`);
  }

  return { conflicts, warnings };
}

/**
 * V-07 : quand une affectation validée existe pour ce module et ce type, seuls les enseignants
 * affectés (à ce groupe ou à cette section) peuvent être placés.
 */
export async function assertTeacherAssigned(params: {
  moduleId: string;
  type: SessionType;
  groupeId: string;
  sectionKey: string;
  enseignantId: string;
}): Promise<void> {
  const { data, error } = await supabase
    .from('affectations')
    .select('enseignant_id, enseignant_nom, cible, vacataire')
    .eq('module_id', params.moduleId)
    .eq('type', params.type)
    .eq('statut', 'validee');
  if (error || !data?.length) return; // pas d'affectation validée : saisie libre
  const target = params.type === 'CM' ? params.sectionKey : params.groupeId;
  const forTarget = data.filter((a) => String(a.cible) === target);
  const rows = forTarget.length ? forTarget : data;
  if (rows.some((a) => String(a.enseignant_id) === params.enseignantId)) return;
  const names = [...new Set(rows.map((a) => String(a.enseignant_nom || '')).filter(Boolean))].join(', ');
  throw new HttpError(422, `V-07 Enseignant non affecté à ce ${params.type}${names ? ` : affectation validée → ${names}` : ''}.`, {
    conflicts: [{ type: 'enseignant', message: `V-07 Seuls les enseignants affectés peuvent être placés${names ? ` (${names})` : ''}.`, seanceId: '' }],
  });
}

/**
 * RG-19 / RG-20 : date chaque occurrence d'une séance.
 * - les jours fériés et vacances du calendrier universitaire sont exclus ;
 * - pendant le Ramadan, le créneau bascule sur celui de même rang de la grille Ramadan ;
 * - si le département a une grille normale, le créneau saisi doit en faire partie.
 */
export async function planDatedSlots(params: {
  departement: string;
  jours: string[];
  creneau: { debut: string; fin: string };
  calendar?: CalendarContext;
}): Promise<{
  planned: { jour: string; creneau: { debut: string; fin: string }; ramadan: boolean; weekIndex: number }[];
  skipped: { jour: string; raison: string }[];
}> {
  const [grilles, calendar] = await Promise.all([
    loadGrilles(params.departement),
    params.calendar ? Promise.resolve(params.calendar) : loadCalendarContext(),
  ]);
  const planned: { jour: string; creneau: { debut: string; fin: string }; ramadan: boolean; weekIndex: number }[] = [];
  const skipped: { jour: string; raison: string }[] = [];
  params.jours.forEach((jour, weekIndex) => {
    const blocked = calendar.blockedReason(jour);
    if (blocked) {
      skipped.push({ jour, raison: blocked });
      return;
    }
    const slot = resolveSlotForDate({ creneau: params.creneau, jour, grilles, calendar });
    planned.push({ jour, creneau: slot.creneau, ramadan: slot.ramadan, weekIndex });
  });
  if (!planned.length) {
    const reason = skipped[0]?.raison || 'calendrier universitaire';
    throw new HttpError(422, `Aucune date disponible pour cette séance — ${reason}.`);
  }
  return { planned, skipped };
}

export async function createSession(
  input: SessionInput,
  actor: AuthUser,
): Promise<Session> {
  if (!canManageDepartment(actor, undefined) && actor.role !== 'N1') {
    throw new HttpError(403, 'Seul le chef de département peut créer une séance.');
  }
  if (!actor.departement) throw new HttpError(403, 'Département non configuré.');

  assertStudyDay(input.jour);
  if (input.creneau.debut >= input.creneau.fin) {
    throw new HttpError(422, 'Le créneau est invalide.');
  }

  const [module, resolved, teacher, roomCheck, booked] = await Promise.all([
    getModule(input.moduleId),
    resolveTargetGroupAndSection({
      type: input.type,
      groupeId: input.groupeId,
      sectionKey: input.sectionKey,
      department: actor.departement,
    }),
    getTeacher(input.enseignantId),
    checkRoomAvailability(input.salleCode),
    loadSemesterActiveSessions(input.semestre),
  ]);
  const room = roomCheck.room;

  if (module.departement !== actor.departement) {
    throw new HttpError(403, 'Module hors de votre département.');
  }
  // RG-04 : un enseignant peut intervenir dans plusieurs départements ; ses conflits sont contrôlés partout.
  if (teacher.profil !== 'A2') {
    throw new HttpError(422, 'La personne choisie n’est pas un enseignant.');
  }
  await assertRoomAttributed(actor.departement, room.code);
  await assertTeacherAssigned({
    moduleId: module.id,
    type: input.type,
    groupeId: resolved.group.id,
    sectionKey: resolved.sectionKey,
    enseignantId: input.enseignantId,
  });

  if (input.sousGroupe && input.type !== 'TP') {
    throw new HttpError(422, 'Les sous-groupes ne concernent que les TP.');
  }
  // E-11 : alternance A/B — l'enseignant a la séance chaque semaine, chaque moitié du groupe une semaine sur deux.
  const alternate = input.sousGroupe === 'AB';
  if (alternate && input.recurrence === 'ponctuelle') {
    throw new HttpError(422, 'L’alternance A/B concerne une série de séances, pas une séance ponctuelle.');
  }
  // E-11 : « quinzaine » = une semaine sur deux (semaine A si la date de départ est en semaine A, sinon B).
  const isFortnight = input.recurrence === 'quinzaine' && !alternate;
  const isWeekly = input.recurrence === 'hebdomadaire' || input.recurrence === 'quinzaine' || alternate;
  const subgroupOfWeek = (weekIndex: number): 'A' | 'B' | undefined =>
    alternate ? (weekIndex % 2 === 0 ? 'A' : 'B') : (input.sousGroupe as 'A' | 'B' | undefined);
  const stepDays = isFortnight ? 14 : 7;
  const weeksCount = isWeekly
    ? Math.max(1, Math.min(24, input.weeks || (isFortnight ? Math.ceil(DEFAULT_SEMESTER_WEEKS / 2) : DEFAULT_SEMESTER_WEEKS)))
    : 1;
  const planning = await planDatedSlots({
    departement: actor.departement,
    jours: Array.from({ length: weeksCount }, (_, i) => addDaysIso(input.jour, i * stepDays)),
    creneau: input.creneau,
  });
  const dates = planning.planned;
  const placement = await checkPlacement({
    moduleId: module.id,
    type: input.type,
    groupeId: resolved.group.id,
    enseignantId: input.enseignantId,
    room,
    dates,
    booked,
    maps: resolved.maps,
  });

  const allConflicts: Conflict[] = [...placement.conflicts];
  for (const { jour: date, creneau, weekIndex } of dates) {
    const candidate = {
      type: input.type,
      groupeId: resolved.group.id,
      sousGroupe: subgroupOfWeek(weekIndex),
      enseignantId: input.enseignantId,
      salleCode: room.code,
      jour: date,
      creneau,
      sectionKey: resolved.sectionKey,
    };
    allConflicts.push(
      ...evaluateSessionConflicts({
        candidate,
        existing: booked,
        groupSectionMap: resolved.maps.groupSectionMap,
      }),
    );
  }

  if (allConflicts.length) {
    const suggestions = buildSuggestionsFromBooked({
      candidate: {
        type: input.type,
        groupeId: resolved.group.id,
        enseignantId: input.enseignantId,
        salleCode: room.code,
        jour: input.jour,
        creneau: input.creneau,
        sectionKey: resolved.sectionKey,
      },
      booked,
      groupSectionMap: resolved.maps.groupSectionMap,
      weeksCount,
    });
    throw new HttpError(409, 'Créneau en conflit.', {
      conflicts: allConflicts.slice(0, 10),
      suggestions,
    });
  }

  const now = new Date().toISOString();
  const seriesId = isWeekly ? randomUUID() : undefined;
  // Alternance : deux séries distinctes (A et B), chacune une semaine sur deux.
  const seriesB = alternate ? randomUUID() : undefined;
  const sessions: Session[] = dates.map(({ jour, creneau, weekIndex }) => ({
    id: seriesId
      ? buildWeeklySessionId(seriesB && subgroupOfWeek(weekIndex) === 'B' ? seriesB : seriesId, weekIndex)
      : `SEANCE-${randomUUID()}`,
    moduleId: module.id,
    type: input.type,
    groupeId: resolved.group.id,
    enseignantId: input.enseignantId,
    salleCode: room.code,
    jour,
    creneau,
    semestre: input.semestre,
    statut: 'brouillon',
    departement: module.departement,
    faculte: module.faculte,
    moduleIntitule: module.intitule,
    groupeLibelle: subgroupLabel(resolved.displayGroupLabel, subgroupOfWeek(weekIndex)),
    enseignantNom: teacher.nom || 'Enseignant',
    salleLibelle: `${room.code} — ${room.batiment}`,
    createdAt: now,
  }));

  const { error } = await supabase.from('seances').insert(sessions.map(toDbSessionRow));
  if (error) throw new HttpError(500, error.message);

  await writeAudit({
    actor,
    action: 'SEANCE_CREEE',
    entite: 'seance',
    entiteId: sessions[0].id,
    metadata: {
      moduleId: module.id,
      type: input.type,
      sectionKey: resolved.sectionKey,
      jour: input.jour,
      creneau: input.creneau,
      recurrence: alternate ? 'alternance_AB' : isFortnight ? 'quinzaine' : isWeekly ? 'hebdomadaire' : 'ponctuelle',
      weeks: weeksCount,
      sousGroupe: input.sousGroupe || null,
      seriesId,
      datesExclues: planning.skipped,
      seancesRamadan: dates.filter((d) => d.ramadan).length,
    },
  });

  return { ...attachSectionMetadata(sessions[0], resolved.maps), warnings: placement.warnings };
}

export async function updateDraftSession(
  id: string,
  input: SessionInput,
  actor: AuthUser,
): Promise<Session> {
  const existing = await getSession(id);
  if (!canManageDepartment(actor, existing.departement)) {
    throw new HttpError(403, 'Séance hors de votre département.');
  }
  if (existing.statut !== 'brouillon') {
    throw new HttpError(409, 'EDT publié et verrouillé. Passez par un rattrapage ou un remplacement.');
  }
  assertStudyDay(input.jour);
  if (input.creneau.debut >= input.creneau.fin) {
    throw new HttpError(422, 'Le créneau est invalide.');
  }

  const [module, resolved, teacher, roomCheck, booked] = await Promise.all([
    getModule(input.moduleId),
    resolveTargetGroupAndSection({
      type: input.type,
      groupeId: input.groupeId,
      sectionKey: input.sectionKey,
      department: actor.departement || existing.departement,
    }),
    getTeacher(input.enseignantId),
    checkRoomAvailability(input.salleCode),
    loadSemesterActiveSessions(input.semestre),
  ]);
  const room = roomCheck.room;

  if (module.departement !== actor.departement) {
    throw new HttpError(403, 'Module hors de votre département.');
  }
  if (teacher.profil !== 'A2') {
    throw new HttpError(422, 'La personne choisie n’est pas un enseignant.');
  }
  await assertRoomAttributed(existing.departement, room.code);
  await assertTeacherAssigned({
    moduleId: module.id,
    type: input.type,
    groupeId: resolved.group.id,
    sectionKey: resolved.sectionKey,
    enseignantId: input.enseignantId,
  });

  const parsedSeries = parseWeeklySessionId(existing.id);
  const updateSeries = input.scope === 'series' && Boolean(parsedSeries);

  let targetSessions: Session[] = [existing];
  if (updateSeries && parsedSeries) {
    const prefix = `SEANCE-W-${parsedSeries.seriesId}-`;
    const seriesDrafts = booked.filter(
      (s) =>
        s.id.startsWith(prefix) &&
        s.statut === 'brouillon' &&
        s.departement === existing.departement,
    );
    if (seriesDrafts.length > 0) {
      targetSessions = seriesDrafts;
    }
  }

  const deltaDays = diffDaysIso(existing.jour, input.jour);
  const excludeIds = new Set(targetSessions.map((s) => s.id));
  const [grilles, calendar] = await Promise.all([
    loadGrilles(existing.departement),
    loadCalendarContext(),
  ]);
  const plannedDates = targetSessions.map((s) => {
    const shifted = s.id === existing.id ? input.jour : addDaysIso(s.jour, deltaDays);
    assertStudyDay(shifted);
    const blocked = calendar.blockedReason(shifted);
    if (blocked) {
      throw new HttpError(422, `Impossible de placer une séance le ${shifted} — ${blocked}.`);
    }
    const slot = resolveSlotForDate({ creneau: input.creneau, jour: shifted, grilles, calendar });
    return { session: s, jour: shifted, creneau: slot.creneau };
  });

  const placement = await checkPlacement({
    moduleId: module.id,
    type: input.type,
    groupeId: resolved.group.id,
    enseignantId: input.enseignantId,
    room,
    dates: plannedDates.map((p) => ({ jour: p.jour, creneau: p.creneau })),
    booked,
    maps: resolved.maps,
    excludeIds,
  });
  // E-11 : le sous-groupe est conservé à la modification (ou changé s'il est fourni).
  if (input.sousGroupe === 'AB') throw new HttpError(422, 'L’alternance A/B se choisit à la création de la série.');
  const sousGroupe = input.type === 'TP' ? input.sousGroupe || parseSubgroup(existing.groupeLibelle) : undefined;
  const allConflicts: Conflict[] = [...placement.conflicts];
  for (const item of plannedDates) {
    const candidate = {
      type: input.type,
      groupeId: resolved.group.id,
      sousGroupe,
      enseignantId: input.enseignantId,
      salleCode: room.code,
      jour: item.jour,
      creneau: item.creneau,
      sectionKey: resolved.sectionKey,
    };
    allConflicts.push(
      ...evaluateSessionConflicts({
        candidate,
        existing: booked,
        groupSectionMap: resolved.maps.groupSectionMap,
        excludeIds,
      }),
    );
  }

  if (allConflicts.length) {
    const suggestions = buildSuggestionsFromBooked({
      candidate: {
        type: input.type,
        groupeId: resolved.group.id,
        enseignantId: input.enseignantId,
        salleCode: room.code,
        jour: input.jour,
        creneau: input.creneau,
        sectionKey: resolved.sectionKey,
      },
      booked,
      groupSectionMap: resolved.maps.groupSectionMap,
      excludeIds,
      weeksCount: plannedDates.length,
    });
    throw new HttpError(409, 'Créneau en conflit.', {
      conflicts: allConflicts.slice(0, 10),
      suggestions,
    });
  }

  const basePatch = {
    module_id: module.id,
    type: input.type,
    groupe_id: resolved.group.id,
    enseignant_id: input.enseignantId,
    salle_code: room.code,
    semestre: input.semestre,
    departement: module.departement,
    faculte: module.faculte,
    module_intitule: module.intitule,
    groupe_libelle: subgroupLabel(resolved.displayGroupLabel, sousGroupe),
    enseignant_nom: teacher.nom || 'Enseignant',
    salle_libelle: `${room.code} — ${room.batiment}`,
  };

  let primaryUpdated: Session | null = null;
  for (const item of plannedDates) {
    const { data, error } = await supabase
      .from('seances')
      .update({
        ...basePatch,
        jour: item.jour,
        heure_debut: item.creneau.debut,
        heure_fin: item.creneau.fin,
      })
      .eq('id', item.session.id)
      .eq('statut', 'brouillon')
      .select('*')
      .single();
    if (error) throw new HttpError(500, error.message);
    if (item.session.id === id) {
      primaryUpdated = mapSession(data);
    }
  }

  await writeAudit({
    actor,
    action: 'SEANCE_MODIFIEE',
    entite: 'seance',
    entiteId: id,
    metadata: {
      moduleId: module.id,
      jour: input.jour,
      scope: updateSeries ? 'series' : 'single',
      updatedCount: plannedDates.length,
    },
  });

  return { ...attachSectionMetadata(primaryUpdated || (await getSession(id)), resolved.maps), warnings: placement.warnings };
}

export async function deleteDraftSession(
  id: string,
  actor: AuthUser,
  scope: 'single' | 'series' = 'single',
): Promise<{ deleted: number; ids: string[] }> {
  const existing = await getSession(id);
  if (!canManageDepartment(actor, existing.departement)) {
    throw new HttpError(403, 'Séance hors de votre département.');
  }
  if (existing.statut !== 'brouillon') {
    throw new HttpError(
      409,
      'Seules les séances en brouillon peuvent être supprimées. Utilisez le rattrapage ou l’annulation pour une séance publiée.',
    );
  }

  const parsedSeries = parseWeeklySessionId(existing.id);
  let targetIds = [existing.id];

  if (scope === 'series' && parsedSeries) {
    const { data, error } = await supabase
      .from('seances')
      .select('id')
      .eq('departement', existing.departement)
      .eq('statut', 'brouillon')
      .like('id', `SEANCE-W-${parsedSeries.seriesId}-%`);
    if (error) throw new HttpError(500, error.message);
    const foundIds = (data || []).map((row) => String(row.id));
    if (foundIds.length > 0) targetIds = foundIds;
  }

  const { error: deleteError } = await supabase
    .from('seances')
    .delete()
    .in('id', targetIds)
    .eq('statut', 'brouillon');
  if (deleteError) throw new HttpError(500, deleteError.message);

  await writeAudit({
    actor,
    action: 'SEANCE_SUPPRIMEE',
    entite: 'seance',
    entiteId: id,
    metadata: {
      scope: scope === 'series' && parsedSeries ? 'series' : 'single',
      seriesId: parsedSeries?.seriesId,
      deleted: targetIds.length,
      moduleId: existing.moduleId,
      jour: existing.jour,
    },
  });

  return { deleted: targetIds.length, ids: targetIds };
}

export async function publishTimetable(
  actor: AuthUser,
  semestre: string,
): Promise<{ published: number }> {
  if (actor.role !== 'N1' || !actor.departement) {
    throw new HttpError(403, 'Seul le chef de département peut publier l’EDT.');
  }

  const [{ data: draftRows, error }, activeSessions, maps] = await Promise.all([
    supabase
      .from('seances')
      .select('*')
      .eq('departement', actor.departement)
      .eq('semestre', semestre)
      .eq('statut', 'brouillon')
      .is('replaces_seance_id', null),
    loadSemesterActiveSessions(semestre),
    loadGroupSectionMaps(),
  ]);
  if (error) throw new HttpError(500, error.message);

  const drafts = (draftRows || []).map(mapSession);
  if (!drafts.length) {
    throw new HttpError(400, 'Aucune séance en brouillon à publier.');
  }

  // E-05 : publication impossible tant qu'un conflit bloquant (RG-04 à RG-07) touche un brouillon.
  const report = await getConflictReport(actor, semestre);
  const draftIdSet = new Set(drafts.map((d) => d.id));
  const blocking = report.bloquants.filter((b) => draftIdSet.has(b.seanceId));
  if (blocking.length) {
    throw new HttpError(409, `Publication bloquée : ${blocking.length} conflit(s) bloquant(s). Consultez le rapport de conflits.`, {
      conflicts: blocking.slice(0, 10).map((b) => ({ type: b.type, message: b.message, seanceId: b.seanceId })),
    });
  }

  const roomStatusCache = new Map<string, Room>();
  for (const session of drafts) {
    if (!isStudyDayIso(session.jour)) {
      throw new HttpError(
        409,
        `Publication bloquée : la séance « ${session.moduleIntitule} » du ${session.jour} tombe en dehors des jours d’étude (dimanche–jeudi).`,
      );
    }
    const conflicts = evaluateSessionConflicts({
      candidate: {
        type: session.type,
        groupeId: session.groupeId,
        enseignantId: session.enseignantId,
        salleCode: session.salleCode,
        jour: session.jour,
        creneau: session.creneau,
      },
      existing: activeSessions,
      groupSectionMap: maps.groupSectionMap,
      excludeIds: new Set([session.id]),
    });
    if (conflicts.length) {
      throw new HttpError(409, `Publication bloquée : conflit sur la séance ${session.id}.`, {
        conflicts,
      });
    }
    let room = roomStatusCache.get(session.salleCode);
    if (!room) {
      room = await getRoom(session.salleCode);
      roomStatusCache.set(session.salleCode, room);
    }
    if (room.statut === 'maintenance') {
      throw new HttpError(409, `Publication bloquée : ${room.code} est en maintenance.`);
    }
  }

  const now = new Date().toISOString();
  const { error: updateError } = await supabase
    .from('seances')
    .update({ statut: 'publiee', published_at: now })
    .in(
      'id',
      drafts.map((s) => s.id),
    );
  if (updateError) throw new HttpError(500, updateError.message);

  // Deduplicate notifications by recipient & series (or session) so weekly series don't spam users.
  const audienceCache = new Map<string, Group>();
  const notifiedStudents = new Set<string>();
  const notifiedTeachers = new Set<string>();

  for (const session of drafts) {
    const parsed = parseWeeklySessionId(session.id);
    const dedupScope = parsed ? `series:${parsed.seriesId}` : `session:${session.id}`;
    const audienceKey = `${session.type}:${session.groupeId}`;
    let audienceGroup = audienceCache.get(audienceKey);
    if (!audienceGroup) {
      audienceGroup = await getSessionAudienceGroup(session);
      audienceCache.set(audienceKey, audienceGroup);
    }

    const labelWhen = parsed
      ? `chaque semaine (${session.creneau.debut}–${session.creneau.fin})`
      : `du ${session.jour} (${session.creneau.debut})`;

    const studentTargets = audienceGroup.etudiants.filter((student) => {
      const key = `${student.id}:${dedupScope}`;
      if (notifiedStudents.has(key)) return false;
      notifiedStudents.add(key);
      return true;
    });

    await Promise.all(
      studentTargets.map((student) =>
        notifyUser(student.id, {
          type: 'edt_publie',
          titre: 'Emploi du temps publié',
          message: `Séance « ${session.moduleIntitule} » (${session.type}) ${labelWhen} publiée.`,
          lien: '/emploi-du-temps',
        }),
      ),
    );

    const teacherKey = `${session.enseignantId}:${dedupScope}`;
    if (!notifiedTeachers.has(teacherKey)) {
      notifiedTeachers.add(teacherKey);
      await notifyUser(session.enseignantId, {
        type: 'edt_publie',
        titre: 'Emploi du temps publié',
        message: `Votre séance « ${session.moduleIntitule} » (${session.type}) ${labelWhen} est publiée.`,
        lien: '/emploi-du-temps',
      });
    }
  }

  await writeAudit({
    actor,
    action: 'EDT_PUBLIE',
    entite: 'semestre',
    entiteId: `${actor.departement}_${semestre}`,
    metadata: { published: drafts.length },
  });

  return { published: drafts.length };
}

export async function notifyTeacherAbsence(sessionId: string, actor: AuthUser): Promise<void> {
  const session = await getSession(sessionId);
  if (actor.role !== 'A2' || actor.uid !== session.enseignantId) {
    throw new HttpError(403, 'Vous ne pouvez signaler que vos propres séances.');
  }
  await notifyN1Department(session.departement, {
    type: 'systeme',
    titre: 'Absence enseignant signalée',
    message: `${session.enseignantNom} signale une absence pour « ${session.moduleIntitule} » le ${session.jour}.`,
    lien: '/emploi-du-temps',
  });
}

export async function proposeRattrapage(params: {
  originalSessionId: string;
  jour: string;
  creneau: { debut: string; fin: string };
  salleCode: string;
  motif: string;
  actor: AuthUser;
}): Promise<RattrapageRequest> {
  const { originalSessionId, jour, creneau, salleCode, motif, actor } = params;
  const original = await getSession(originalSessionId);

  const isTeacherOwner = actor.role === 'A2' && actor.uid === original.enseignantId;
  const isN1Dept = actor.role === 'N1' && actor.departement === original.departement;
  if (!isTeacherOwner && !isN1Dept) {
    throw new HttpError(
      403,
      'Seul l’enseignant titulaire ou le chef de département peut proposer un rattrapage.',
    );
  }
  if (original.statut === 'brouillon' || original.statut === 'annulee') {
    throw new HttpError(409, 'Le rattrapage doit porter sur une séance publiée.');
  }
  assertStudyDay(jour);
  if (creneau.debut >= creneau.fin) {
    throw new HttpError(422, 'Le créneau proposé est invalide.');
  }

  const roomCheck = await checkRoomAvailability(salleCode);
  const candidate = {
    moduleId: original.moduleId,
    type: original.type,
    groupeId: original.groupeId,
    enseignantId: original.enseignantId,
    salleCode: roomCheck.room.code,
    jour,
    creneau,
    semestre: original.semestre,
  };
  const conflicts = await checkSessionConflicts(candidate);
  if (conflicts.length) {
    throw new HttpError(409, 'Créneau de rattrapage en conflit.', { conflicts });
  }

  const id = `RATT-${randomUUID()}`;
  const createdAt = new Date().toISOString();
  const salleLibelle = `${roomCheck.room.code} — ${roomCheck.room.batiment}`;

  const { error } = await supabase.from('seances').insert({
    id,
    module_id: original.moduleId,
    type: original.type,
    groupe_id: original.groupeId,
    enseignant_id: original.enseignantId,
    salle_code: roomCheck.room.code,
    jour,
    heure_debut: creneau.debut,
    heure_fin: creneau.fin,
    semestre: original.semestre,
    statut: 'brouillon',
    departement: original.departement,
    faculte: original.faculte,
    module_intitule: original.moduleIntitule,
    groupe_libelle: original.groupeLibelle,
    enseignant_nom: original.enseignantNom,
    salle_libelle: salleLibelle,
    created_at: createdAt,
    replaces_seance_id: original.id,
  });
  if (error) throw new HttpError(500, error.message);

  await writeAudit({
    actor,
    action: 'RATTRAPAGE_PROPOSE',
    entite: 'rattrapage',
    entiteId: id,
    metadata: {
      originalSessionId: original.id,
      motif: motif.trim(),
      jour,
      creneau,
      salleCode: roomCheck.room.code,
      degradedR13: roomCheck.degraded,
    },
  });

  await notifyN1Department(original.departement, {
    type: 'systeme',
    titre: 'Demande de rattrapage / remplacement',
    message: `${original.enseignantNom} propose un rattrapage pour « ${original.moduleIntitule} » le ${jour} (${creneau.debut}–${creneau.fin}).`,
    lien: '/emploi-du-temps',
  });

  return {
    id,
    replacesSeanceId: original.id,
    moduleId: original.moduleId,
    moduleIntitule: original.moduleIntitule,
    type: original.type,
    groupeId: original.groupeId,
    groupeLibelle: original.groupeLibelle,
    enseignantId: original.enseignantId,
    enseignantNom: original.enseignantNom,
    salleCode: roomCheck.room.code,
    salleLibelle,
    jour,
    creneau,
    semestre: original.semestre,
    departement: original.departement,
    faculte: original.faculte,
    statut: 'en_attente',
    motif: motif.trim(),
    createdAt,
    degradedR13: roomCheck.degraded,
    originalSession: original,
  };
}

export async function listRattrapages(actor: AuthUser): Promise<RattrapageRequest[]> {
  let query = supabase
    .from('seances')
    .select('*')
    .not('replaces_seance_id', 'is', null)
    .order('created_at', { ascending: false });

  if (actor.role === 'A1') {
    const ids = actor.groupeIds || [];
    if (!ids.length) return [];
    const maps = await loadGroupSectionMaps();
    const expanded = new Set<string>(ids);
    for (const gid of ids) {
      const info = maps.groupSectionMap.get(gid);
      if (info) {
        for (const sg of maps.sectionGroupIds.get(info.sectionKey) || []) expanded.add(sg);
      }
    }
    query = query.in('groupe_id', [...expanded]).eq('statut', 'rattrapage');
  } else if (actor.role === 'A2') {
    query = query.eq('enseignant_id', actor.uid);
  } else if (actor.role === 'N1') {
    query = query.eq('departement', actor.departement || '');
  } else if (actor.role === 'N2') {
    query = query.eq('faculte', actor.faculte || '');
  }

  const { data: rows, error } = await query;
  if (error) throw new HttpError(500, error.message);
  let sessions = (rows || []).map(mapSession);
  if (actor.role === 'A1') {
    const ids = new Set(actor.groupeIds || []);
    sessions = sessions.filter((s) => s.type === 'CM' || ids.has(s.groupeId));
  }
  if (!sessions.length) return [];

  const ids = sessions.map((s) => s.id);
  const origIds = [...new Set(sessions.map((s) => s.replacesSeanceId).filter(Boolean) as string[])];

  const [{ data: auditRows }, { data: origRows }] = await Promise.all([
    supabase
      .from('audit_logs')
      .select('*')
      .eq('entite', 'rattrapage')
      .in('entite_id', ids)
      .order('created_at', { ascending: true }),
    origIds.length
      ? supabase.from('seances').select('*').in('id', origIds)
      : Promise.resolve({ data: [] }),
  ]);

  const origById = new Map((origRows || []).map((r) => [String(r.id), mapSession(r)]));
  const auditById = new Map<
    string,
    { motif?: string; decisionMotif?: string; decidedAt?: string; degradedR13?: boolean }
  >();
  for (const row of auditRows || []) {
    const eid = String(row.entite_id);
    const entry = auditById.get(eid) || {};
    const meta = (row.metadata || {}) as Record<string, unknown>;
    if (row.action === 'RATTRAPAGE_PROPOSE') {
      entry.motif = String(meta.motif || '');
      entry.degradedR13 = Boolean(meta.degradedR13);
    } else if (row.action === 'RATTRAPAGE_CONFIRME' || row.action === 'RATTRAPAGE_REFUSE') {
      entry.decisionMotif = String(meta.motif || '');
      entry.decidedAt = String(row.created_at);
    }
    auditById.set(eid, entry);
  }

  return sessions.map((s) => {
    const meta = auditById.get(s.id) || {};
    const statut: RattrapageRequest['statut'] =
      s.statut === 'rattrapage'
        ? 'confirmee'
        : s.statut === 'annulee'
          ? 'refusee'
          : 'en_attente';
    return {
      id: s.id,
      replacesSeanceId: s.replacesSeanceId || '',
      moduleId: s.moduleId,
      moduleIntitule: s.moduleIntitule,
      type: s.type,
      groupeId: s.groupeId,
      groupeLibelle: s.groupeLibelle,
      enseignantId: s.enseignantId,
      enseignantNom: s.enseignantNom,
      salleCode: s.salleCode,
      salleLibelle: s.salleLibelle,
      jour: s.jour,
      creneau: s.creneau,
      semestre: s.semestre,
      departement: s.departement,
      faculte: s.faculte,
      statut,
      motif: meta.motif || 'Absence signalée / rattrapage proposé',
      decisionMotif: meta.decisionMotif,
      createdAt: s.createdAt,
      decidedAt: meta.decidedAt || s.publishedAt,
      degradedR13: meta.degradedR13,
      originalSession: s.replacesSeanceId ? origById.get(s.replacesSeanceId) || null : null,
    };
  });
}

export async function decideRattrapage(params: {
  id: string;
  decision: 'confirmee' | 'refusee';
  motif: string;
  actor: AuthUser;
}): Promise<RattrapageRequest> {
  const { id, decision, motif, actor } = params;
  const proposed = await getSession(id);
  if (!proposed.replacesSeanceId) {
    throw new HttpError(400, 'Cette séance n’est pas une demande de rattrapage.');
  }
  if (!canManageDepartment(actor, proposed.departement)) {
    throw new HttpError(403, 'Seul le chef de département peut valider ce rattrapage.');
  }
  if (proposed.statut !== 'brouillon') {
    throw new HttpError(409, 'Cette demande de rattrapage a déjà été traitée.');
  }

  const now = new Date().toISOString();
  if (decision === 'confirmee') {
    assertStudyDay(proposed.jour);
    await checkRoomAvailability(proposed.salleCode);
    const conflicts = await checkSessionConflicts(
      {
        type: proposed.type,
        groupeId: proposed.groupeId,
        enseignantId: proposed.enseignantId,
        salleCode: proposed.salleCode,
        jour: proposed.jour,
        creneau: proposed.creneau,
        semestre: proposed.semestre,
      },
      proposed.id,
    );
    if (conflicts.length) {
      throw new HttpError(409, 'Confirmation bloquée : créneau en conflit.', { conflicts });
    }

    const { error: updError } = await supabase
      .from('seances')
      .update({ statut: 'rattrapage', published_at: now })
      .eq('id', proposed.id)
      .eq('statut', 'brouillon');
    if (updError) throw new HttpError(500, updError.message);

    await supabase
      .from('seances')
      .update({ statut: 'annulee' })
      .eq('id', proposed.replacesSeanceId)
      .eq('statut', 'publiee');

    const group = await getSessionAudienceGroup(proposed);
    await Promise.all([
      ...group.etudiants.map((student) =>
        notifyUser(student.id, {
          type: 'edt_publie',
          titre: 'Séance de rattrapage confirmée',
          message: `Rattrapage « ${proposed.moduleIntitule} » programmé le ${proposed.jour} (${proposed.creneau.debut}–${proposed.creneau.fin}) en ${proposed.salleCode}.`,
          lien: '/emploi-du-temps',
        }),
      ),
      notifyUser(proposed.enseignantId, {
        type: 'edt_publie',
        titre: 'Rattrapage confirmé',
        message: `Votre rattrapage « ${proposed.moduleIntitule} » du ${proposed.jour} est confirmé et publié.`,
        lien: '/emploi-du-temps',
      }),
    ]);

    await writeAudit({
      actor,
      action: 'RATTRAPAGE_CONFIRME',
      entite: 'rattrapage',
      entiteId: proposed.id,
      metadata: {
        originalSessionId: proposed.replacesSeanceId,
        motif: motif.trim(),
      },
    });
  } else {
    const { error: updError } = await supabase
      .from('seances')
      .update({ statut: 'annulee' })
      .eq('id', proposed.id)
      .eq('statut', 'brouillon');
    if (updError) throw new HttpError(500, updError.message);

    await notifyUser(proposed.enseignantId, {
      type: 'systeme',
      titre: 'Rattrapage refusé',
      message: `Votre proposition de rattrapage pour « ${proposed.moduleIntitule} » a été refusée.${motif.trim() ? ` Motif : ${motif.trim()}` : ''}`,
      lien: '/emploi-du-temps',
    });

    await writeAudit({
      actor,
      action: 'RATTRAPAGE_REFUSE',
      entite: 'rattrapage',
      entiteId: proposed.id,
      metadata: {
        originalSessionId: proposed.replacesSeanceId,
        motif: motif.trim(),
      },
    });
  }

  const all = await listRattrapages(actor);
  const found = all.find((r) => r.id === proposed.id);
  if (!found) throw new HttpError(404, 'Rattrapage introuvable.');
  return found;
}

export async function notifySessionAudience(
  session: Session,
  input: { type: 'seance_modifiee' | 'remplacement' | 'absence_enseignant'; titre: string; message: string },
  extraUserIds: string[] = [],
): Promise<number> {
  const audience = await getSessionAudienceGroup(session);
  const recipients = new Set<string>([
    ...audience.etudiants.map((student) => student.id),
    session.enseignantId,
    ...extraUserIds,
  ]);
  await Promise.all(
    [...recipients].map((uid) =>
      notifyUser(uid, { ...input, lien: '/emploi-du-temps' }),
    ),
  );
  return recipients.size;
}

/**
 * Déplacement d'une séance déjà publiée (scénario : « déplacement → notification des concernés »).
 * Contrôles identiques à la création (conflits, grille, calendrier, salles attribuées, endettés),
 * puis notification de l'enseignant et de tous les étudiants concernés.
 */
export async function movePublishedSession(
  id: string,
  input: { jour: string; creneau: { debut: string; fin: string }; salleCode?: string; motif?: string },
  actor: AuthUser,
): Promise<{ session: Session; notified: number }> {
  const existing = await getSession(id);
  if (!canManageDepartment(actor, existing.departement)) {
    throw new HttpError(403, 'Seul le chef de département peut déplacer une séance de son département.');
  }
  if (existing.statut !== 'publiee' && existing.statut !== 'rattrapage') {
    throw new HttpError(409, 'Seule une séance publiée peut être déplacée (les brouillons se modifient directement).');
  }
  if (existing.appelClosAt) {
    throw new HttpError(409, 'L’appel de cette séance est clôturé : elle ne peut plus être déplacée.');
  }
  assertStudyDay(input.jour);
  const salleCode = input.salleCode || existing.salleCode;
  const [roomCheck, booked, maps] = await Promise.all([
    checkRoomAvailability(salleCode),
    loadSemesterActiveSessions(existing.semestre),
    loadGroupSectionMaps(),
  ]);
  await assertRoomAttributed(existing.departement, salleCode);
  const planning = await planDatedSlots({
    departement: existing.departement,
    jours: [input.jour],
    creneau: input.creneau,
  });
  const target = planning.planned[0];
  const sectionKey = maps.groupSectionMap.get(existing.groupeId)?.sectionKey;
  const candidate = {
    type: existing.type,
    groupeId: existing.groupeId,
    enseignantId: existing.enseignantId,
    salleCode,
    jour: target.jour,
    creneau: target.creneau,
    sectionKey,
  };
  const excludeIds = new Set([existing.id]);
  const placement = await checkPlacement({
    moduleId: existing.moduleId,
    type: existing.type,
    groupeId: existing.groupeId,
    enseignantId: existing.enseignantId,
    room: roomCheck.room,
    dates: [{ jour: target.jour, creneau: target.creneau }],
    booked,
    maps,
    excludeIds,
  });
  const conflicts = [
    ...placement.conflicts,
    ...evaluateSessionConflicts({ candidate, existing: booked, groupSectionMap: maps.groupSectionMap, excludeIds }),
  ];
  if (conflicts.length) {
    const suggestions = buildSuggestionsFromBooked({
      candidate,
      booked,
      groupSectionMap: maps.groupSectionMap,
      excludeIds,
      weeksCount: 1,
    });
    throw new HttpError(409, 'Créneau en conflit.', { conflicts: conflicts.slice(0, 10), suggestions });
  }

  const room = roomCheck.room;
  const { data, error } = await supabase
    .from('seances')
    .update({
      jour: target.jour,
      heure_debut: target.creneau.debut,
      heure_fin: target.creneau.fin,
      salle_code: room.code,
      salle_libelle: `${room.code} — ${room.batiment}`,
    })
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw new HttpError(500, error.message);
  const moved = mapSession(data);

  const notified = await notifySessionAudience(moved, {
    type: 'seance_modifiee',
    titre: 'Séance déplacée',
    message: `« ${existing.moduleIntitule} » (${existing.type}) du ${existing.jour} ${existing.creneau.debut} est déplacée au ${moved.jour} ${moved.creneau.debut}–${moved.creneau.fin}, salle ${room.code}.${input.motif ? ` Motif : ${input.motif}` : ''}`,
  });

  emailUser(moved.enseignantId, {
    subject: `Séance déplacée : ${existing.moduleIntitule}`,
    heading: 'Une de vos séances a été déplacée',
    message: `Le chef de département a déplacé une séance publiée.${input.motif ? ` Motif : ${input.motif}` : ''}`,
    details: [
      `Avant : ${longDate(existing.jour)}, ${existing.creneau.debut}–${existing.creneau.fin}, salle ${existing.salleCode}`,
      `Après : ${longDate(moved.jour)}, ${moved.creneau.debut}–${moved.creneau.fin}, salle ${room.code}`,
      `${existing.moduleIntitule} (${existing.type}) — ${existing.groupeLibelle}`,
    ],
    actionPath: '/emploi-du-temps',
  });
  await writeAudit({
    actor,
    action: 'SEANCE_DEPLACEE',
    entite: 'seance',
    entiteId: id,
    metadata: {
      avant: { jour: existing.jour, creneau: existing.creneau, salle: existing.salleCode },
      apres: { jour: moved.jour, creneau: moved.creneau, salle: room.code },
      motif: input.motif || null,
      notifies: notified,
    },
  });
  return { session: { ...attachSectionMetadata(moved, maps), warnings: placement.warnings }, notified };
}

/** AE-06 / AE-07 : remplacement de l'enseignant d'une séance (contrôle de conflit sur le remplaçant). */
export async function replaceSessionTeacher(
  id: string,
  remplacantId: string,
  actor: AuthUser,
): Promise<{ session: Session; remplacantNom: string }> {
  const existing = await getSession(id);
  if (!canManageDepartment(actor, existing.departement)) {
    throw new HttpError(403, 'Seul le chef de département désigne un remplaçant.');
  }
  // Une séance annulée pour absence de l'enseignant peut être rétablie avec un remplaçant (AE-06).
  if (existing.statut === 'brouillon' || (existing.statut === 'annulee' && !existing.enseignantAbsent)) {
    throw new HttpError(409, 'Seule une séance publiée peut être confiée à un remplaçant.');
  }
  if (remplacantId === existing.enseignantId) {
    throw new HttpError(422, 'Le remplaçant doit être un autre enseignant.');
  }
  const [teacher, booked, maps] = await Promise.all([
    getTeacher(remplacantId),
    loadSemesterActiveSessions(existing.semestre),
    loadGroupSectionMaps(),
  ]);
  if (teacher.profil !== 'A2') {
    throw new HttpError(422, 'Le remplaçant doit être un enseignant.');
  }
  const conflicts = evaluateSessionConflicts({
    candidate: {
      type: existing.type,
      groupeId: existing.groupeId,
      enseignantId: remplacantId,
      salleCode: existing.salleCode,
      jour: existing.jour,
      creneau: existing.creneau,
      sectionKey: maps.groupSectionMap.get(existing.groupeId)?.sectionKey,
    },
    existing: booked,
    groupSectionMap: maps.groupSectionMap,
    excludeIds: new Set([existing.id]),
  }).filter((c) => c.type === 'enseignant');
  if (conflicts.length) {
    throw new HttpError(409, `${teacher.nom} n’est pas disponible à ce créneau.`, { conflicts });
  }

  const { data, error } = await supabase
    .from('seances')
    .update({
      enseignant_id: remplacantId,
      enseignant_nom: teacher.nom,
      enseignant_absent: null,
      statut: existing.statut === 'annulee' ? (existing.replacesSeanceId ? 'rattrapage' : 'publiee') : existing.statut,
    })
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw new HttpError(500, error.message);
  const updated = mapSession(data);
  await notifySessionAudience(
    updated,
    {
      type: 'remplacement',
      titre: 'Enseignant remplacé',
      message: `« ${existing.moduleIntitule} » du ${existing.jour} ${existing.creneau.debut} sera assurée par ${teacher.nom} (remplacement de ${existing.enseignantNom}).`,
    },
    [existing.enseignantId],
  );
  emailUser(remplacantId, {
    subject: `Remplacement à assurer : ${existing.moduleIntitule} le ${existing.jour}`,
    heading: 'Vous assurez une séance en remplacement',
    message: `Le chef de département vous confie cette séance en remplacement de ${existing.enseignantNom}. Elle compte dans votre volume horaire.`,
    details: [
      `${longDate(existing.jour)}, ${existing.creneau.debut}–${existing.creneau.fin}`,
      `${existing.moduleIntitule} (${existing.type}) — ${existing.groupeLibelle}`,
      `Salle ${existing.salleLibelle}`,
    ],
    actionLabel: 'Voir mon emploi du temps',
    actionPath: '/emploi-du-temps',
  });
  await writeAudit({
    actor,
    action: 'SEANCE_REMPLACANT_DESIGNE',
    entite: 'seance',
    entiteId: id,
    metadata: { ancien: existing.enseignantId, remplacant: remplacantId },
  });
  return { session: updated, remplacantNom: teacher.nom };
}

export interface ConflictReportItem {
  niveau: 'bloquant' | 'avertissement';
  type: string;
  message: string;
  seanceId: string;
  moduleIntitule: string;
  groupeLibelle: string;
  jour: string;
  creneau: { debut: string; fin: string };
  statut: Session['statut'];
}

/**
 * E-05 : rapport de conflits de l'EDT complet du département, consultable avant publication.
 * Une ligne par série hebdomadaire (la première occurrence en conflit), conflits bloquants
 * (RG-04 à RG-07) puis avertissements (RG-08 / RG-21).
 */
export async function getConflictReport(
  actor: AuthUser,
  semestre: string,
): Promise<{ bloquants: ConflictReportItem[]; avertissements: ConflictReportItem[]; brouillons: number; publiable: boolean }> {
  if (actor.role !== 'N1' || !actor.departement) throw new HttpError(403, 'Rapport réservé au chef de département.');
  const [all, maps, roomsRes, debts] = await Promise.all([
    loadSemesterActiveSessions(semestre),
    loadGroupSectionMaps(),
    supabase.from('salles').select('*'),
    loadActiveDebts(),
  ]);
  const rooms = new Map((roomsRes.data || []).map((r) => [String(r.code), mapRoom(r)]));
  const mine = all.filter((s) => s.departement === actor.departement);
  const byDay = new Map<string, Session[]>();
  for (const s of all) byDay.set(s.jour, [...(byDay.get(s.jour) || []), s]);

  const { data: memberRows } = await supabase.from('groupe_etudiants').select('groupe_id');
  const groupSize = new Map<string, number>();
  for (const r of memberRows || []) groupSize.set(String(r.groupe_id), (groupSize.get(String(r.groupe_id)) || 0) + 1);

  const seriesOf = (s: Session) => parseWeeklySessionId(s.id)?.seriesId || s.id;
  const seen = new Set<string>();
  const bloquants: ConflictReportItem[] = [];
  const avertissements: ConflictReportItem[] = [];
  const item = (s: Session, niveau: ConflictReportItem['niveau'], type: string, message: string): ConflictReportItem => ({
    niveau,
    type,
    message,
    seanceId: s.id,
    moduleIntitule: s.moduleIntitule,
    groupeLibelle: s.groupeLibelle,
    jour: s.jour,
    creneau: s.creneau,
    statut: s.statut,
  });

  for (const s of mine.sort((a, b) => (a.jour + a.creneau.debut).localeCompare(b.jour + b.creneau.debut))) {
    const series = seriesOf(s);
    const others = (byDay.get(s.jour) || []).filter((o) => o.id !== s.id);
    for (const c of evaluateSessionConflicts({
      candidate: { type: s.type, groupeId: s.groupeId, enseignantId: s.enseignantId, salleCode: s.salleCode, jour: s.jour, creneau: s.creneau },
      existing: others,
      groupSectionMap: maps.groupSectionMap,
    })) {
      const other = others.find((o) => o.id === c.seanceId);
      const key = [series, other ? seriesOf(other) : c.seanceId].sort().join('|') + c.type;
      if (seen.has(key)) continue;
      seen.add(key);
      bloquants.push(item(s, 'bloquant', c.type, c.message));
    }
    const sizeKey = `${series}|room`;
    if (!seen.has(sizeKey)) {
      seen.add(sizeKey);
      const room = rooms.get(s.salleCode);
      const groupIds = s.type === 'CM' ? maps.sectionGroupIds.get(maps.groupSectionMap.get(s.groupeId)?.sectionKey || '') || [s.groupeId] : [s.groupeId];
      const enrolment = groupIds.reduce((n, g) => n + (groupSize.get(g) || 0), 0);
      if (room && enrolment > room.capacite) {
        bloquants.push(item(s, 'bloquant', 'capacite', `RG-07 Capacité : ${room.code} (${room.capacite} places) pour ${enrolment} étudiants.`));
      }
      const t = room?.type || 'td';
      const ok = s.type === 'CM' ? t === 'amphi' || t === 'td' : s.type === 'TD' ? t === 'td' : t === 'tp' || t === 'labo';
      if (room && !ok) bloquants.push(item(s, 'bloquant', 'type_salle', `RG-07 Type de salle : un ${s.type} ne peut pas avoir lieu en ${ROOM_TYPE_LABEL[t]} (${room.code}).`));
      for (const c of evaluateDebtConflicts({
        candidate: { moduleId: s.moduleId, type: s.type, groupeId: s.groupeId, jour: s.jour, creneau: s.creneau },
        existing: others,
        debts,
        sectionOf: (gid) => maps.groupSectionMap.get(gid)?.sectionKey,
      })) {
        avertissements.push(item(s, 'avertissement', 'endette', `RG-21 ${c.message}`));
      }
    }
  }
  const draftIds = new Set(mine.filter((s) => s.statut === 'brouillon').map((s) => s.id));
  return {
    bloquants,
    avertissements,
    brouillons: draftIds.size,
    publiable: draftIds.size > 0 && !bloquants.some((b) => draftIds.has(b.seanceId)),
  };
}
