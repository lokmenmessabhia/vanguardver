import type { Group, Session, SessionType, TimeSlot } from './types.js';

export interface StudyWeekday {
  value: 0 | 1 | 2 | 3 | 4;
  label: string;
  short: string;
}

/** Study week runs Sunday (0) through Thursday (4). Friday (5) and Saturday (6) are off. */
export const STUDY_WEEKDAYS: StudyWeekday[] = [
  { value: 0, label: 'Dimanche', short: 'Dim' },
  { value: 1, label: 'Lundi', short: 'Lun' },
  { value: 2, label: 'Mardi', short: 'Mar' },
  { value: 3, label: 'Mercredi', short: 'Mer' },
  { value: 4, label: 'Jeudi', short: 'Jeu' },
];

export const DEFAULT_SEMESTER_WEEKS = 14;

export interface SectionInfo {
  key: string;
  label: string;
  section: string;
  niveau: string;
  specialite: string;
  departement: string;
  faculte: string;
  groups: Group[];
}

export interface ConflictDetail {
  type: 'enseignant' | 'salle' | 'section' | 'groupe' | 'endette' | 'capacite' | 'type_salle' | 'emd';
  message: string;
  seanceId: string;
  moduleIntitule?: string;
  salleCode?: string;
  creneau?: TimeSlot;
  jour?: string;
}

export function getWeekdayFromIso(jour: string): number {
  return new Date(`${jour}T12:00:00Z`).getUTCDay();
}

export function isStudyDayIso(jour: string): boolean {
  const day = getWeekdayFromIso(jour);
  return day >= 0 && day <= 4;
}

export function addDaysIsoShared(jour: string, days: number): string {
  const date = new Date(`${jour}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function sundayOfIso(jour: string): string {
  const day = getWeekdayFromIso(jour);
  return addDaysIsoShared(jour, -day);
}

export function nextStudyDayIso(jour: string): string {
  let candidate = addDaysIsoShared(jour, 1);
  while (!isStudyDayIso(candidate)) {
    candidate = addDaysIsoShared(candidate, 1);
  }
  return candidate;
}

export function getSectionKey(
  group: Pick<Group, 'departement' | 'specialite' | 'niveau' | 'section'>,
): string {
  return `${group.departement}::${group.specialite}::${group.niveau}::${group.section}`;
}

export function formatSectionLabel(
  group: Pick<Group, 'specialite' | 'niveau' | 'section'>,
): string {
  return `${group.niveau} ${group.specialite} — Section ${group.section}`;
}

export function buildSectionsCatalog(groups: Group[]): SectionInfo[] {
  const map = new Map<string, SectionInfo>();
  for (const group of groups) {
    const key = getSectionKey(group);
    const existing = map.get(key);
    if (existing) {
      existing.groups.push(group);
    } else {
      map.set(key, {
        key,
        label: formatSectionLabel(group),
        section: group.section,
        niveau: group.niveau,
        specialite: group.specialite,
        departement: group.departement,
        faculte: group.faculte,
        groups: [group],
      });
    }
  }
  return [...map.values()].sort((a, b) => a.label.localeCompare(b.label));
}

export function parseWeeklySessionId(
  id: string,
): { seriesId: string; weekIndex: number } | null {
  const match = /^SEANCE-W-(.+)-(\d+)$/.exec(id);
  if (!match) return null;
  return { seriesId: match[1], weekIndex: Number(match[2]) };
}

export function buildWeeklySessionId(seriesId: string, weekIndex: number): string {
  return `SEANCE-W-${seriesId}-${String(weekIndex).padStart(2, '0')}`;
}

function toMinutesShared(value: string): number {
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

function slotsOverlap(a: TimeSlot, b: TimeSlot): boolean {
  return toMinutesShared(a.debut) < toMinutesShared(b.fin) &&
    toMinutesShared(b.debut) < toMinutesShared(a.fin);
}

/** E-11 : sous-groupe de TP (A ou B), porté par le libellé du groupe de la séance (« G1 · TP A »). */
export type SousGroupe = 'A' | 'B';
export const SUBGROUP_SEPARATOR = ' · TP ';

export function parseSubgroup(groupeLibelle: string | undefined): SousGroupe | undefined {
  const match = / · TP ([AB])$/.exec(groupeLibelle || '');
  return match ? (match[1] as SousGroupe) : undefined;
}

export function subgroupLabel(groupLabel: string, sousGroupe?: SousGroupe): string {
  return sousGroupe ? `${groupLabel}${SUBGROUP_SEPARATOR}${sousGroupe}` : groupLabel;
}

/**
 * Étudiants d'un sous-groupe : première moitié (A) ou seconde moitié (B) de la liste du groupe,
 * dans l'ordre de la liste. Sans sous-groupe : tout le groupe.
 */
export function studentsOfSubgroup<T>(students: T[], sousGroupe?: SousGroupe): T[] {
  if (!sousGroupe) return students;
  const half = Math.ceil(students.length / 2);
  return sousGroupe === 'A' ? students.slice(0, half) : students.slice(half);
}

export interface ConflictCandidate {
  type: SessionType;
  groupeId: string;
  /** E-11 : sous-groupe de TP ; deux sous-groupes différents du même groupe ne sont pas en conflit. */
  sousGroupe?: SousGroupe;
  enseignantId: string;
  salleCode: string;
  jour: string;
  creneau: TimeSlot;
  sectionKey?: string;
}

export function evaluateSessionConflicts(params: {
  candidate: ConflictCandidate;
  existing: Session[];
  groupSectionMap: Map<string, { sectionKey: string; sectionLabel: string }>;
  excludeIds?: Set<string>;
}): ConflictDetail[] {
  const { candidate, existing, groupSectionMap, excludeIds } = params;
  const candSection =
    candidate.sectionKey || groupSectionMap.get(candidate.groupeId)?.sectionKey;

  const conflicts: ConflictDetail[] = [];
  for (const other of existing) {
    if (excludeIds?.has(other.id)) continue;
    if (other.statut === 'annulee') continue;
    if (other.jour !== candidate.jour) continue;
    if (!slotsOverlap(candidate.creneau, other.creneau)) continue;

    if (other.enseignantId === candidate.enseignantId) {
      conflicts.push({
        type: 'enseignant',
        message: `Conflit enseignant (${candidate.jour}) : ${other.enseignantNom} a déjà « ${other.moduleIntitule} » (${other.salleLibelle}, ${other.creneau.debut}–${other.creneau.fin}).`,
        seanceId: other.id,
        moduleIntitule: other.moduleIntitule,
        salleCode: other.salleCode,
        creneau: other.creneau,
        jour: candidate.jour,
      });
    }

    if (other.salleCode === candidate.salleCode) {
      conflicts.push({
        type: 'salle',
        message: `Conflit salle (${candidate.jour}) : ${other.salleLibelle} est déjà occupée par « ${other.moduleIntitule} » (${other.groupeLibelle}, ${other.creneau.debut}–${other.creneau.fin}).`,
        seanceId: other.id,
        moduleIntitule: other.moduleIntitule,
        salleCode: other.salleCode,
        creneau: other.creneau,
        jour: candidate.jour,
      });
    }

    const otherSectionInfo = groupSectionMap.get(other.groupeId);
    const otherSection = other.sectionKey || otherSectionInfo?.sectionKey;
    const sectionConflict =
      Boolean(candSection && otherSection && candSection === otherSection) &&
      (candidate.type === 'CM' || other.type === 'CM');

    if (sectionConflict) {
      const label = otherSectionInfo?.sectionLabel || other.groupeLibelle;
      conflicts.push({
        type: 'section',
        message: `Conflit section (${candidate.jour}) : ${label} a déjà « ${other.moduleIntitule} » (${other.type}, ${other.creneau.debut}–${other.creneau.fin}).`,
        seanceId: other.id,
        moduleIntitule: other.moduleIntitule,
        salleCode: other.salleCode,
        creneau: other.creneau,
        jour: candidate.jour,
      });
    } else if (
      other.groupeId === candidate.groupeId &&
      // E-11 : les sous-groupes A et B d'un même groupe peuvent avoir TP en même temps.
      !(candidate.sousGroupe && parseSubgroup(other.groupeLibelle) && candidate.sousGroupe !== parseSubgroup(other.groupeLibelle))
    ) {
      conflicts.push({
        type: 'groupe',
        message: `Conflit groupe (${candidate.jour}) : ${other.groupeLibelle} a déjà « ${other.moduleIntitule} » (${other.type}, ${other.creneau.debut}–${other.creneau.fin}).`,
        seanceId: other.id,
        moduleIntitule: other.moduleIntitule,
        salleCode: other.salleCode,
        creneau: other.creneau,
        jour: candidate.jour,
      });
    }
  }

  return conflicts;
}
