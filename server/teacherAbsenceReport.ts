import type { AbsenceEnseignant } from '../shared/types.js';

/** AE-08 : synthèse mensuelle des absences d'enseignants (fonctions pures). */

export interface MonthlyTeacherLine {
  enseignantId: string;
  enseignantNom: string;
  departement: string;
  absences: number;
  seances: number;
  confirmees: number;
  levees: number;
  enAttente: number;
  remplacees: number;
  rattrapees: number;
}

export interface MonthlyDepartmentLine {
  departement: string;
  absences: number;
  seances: number;
  confirmees: number;
  levees: number;
  enAttente: number;
  remplacees: number;
  rattrapees: number;
  enseignants: number;
}

export interface MonthlyTeacherAbsenceReport {
  mois: string;
  perimetre: string;
  totaux: Omit<MonthlyDepartmentLine, 'departement'>;
  departements: MonthlyDepartmentLine[];
  enseignants: MonthlyTeacherLine[];
}

export function isValidMonth(month: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
}

/** Mois précédent au format AAAA-MM. */
export function previousMonth(date: Date): string {
  const d = new Date(date.getFullYear(), date.getMonth() - 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

const CONFIRMED = new Set(['injustifiee', 'justifiee']);
const PENDING = new Set(['presumee', 'declaree', 'regularisee']);

export function buildMonthlyTeacherAbsenceReport(
  absences: AbsenceEnseignant[],
  mois: string,
  perimetre: string,
): MonthlyTeacherAbsenceReport {
  const inMonth = absences.filter((a) => a.statut !== 'annulee' && a.dateDebut.slice(0, 7) === mois);
  const teachers = new Map<string, MonthlyTeacherLine>();
  for (const a of inMonth) {
    const line = teachers.get(a.enseignantId) || {
      enseignantId: a.enseignantId,
      enseignantNom: a.enseignantNom,
      departement: a.departement,
      absences: 0,
      seances: 0,
      confirmees: 0,
      levees: 0,
      enAttente: 0,
      remplacees: 0,
      rattrapees: 0,
    };
    line.absences += 1;
    line.seances += Math.max(1, a.seancesIds.length || (a.seanceId ? 1 : 0));
    if (CONFIRMED.has(a.statut)) line.confirmees += 1;
    else if (a.statut === 'levee') line.levees += 1;
    else if (PENDING.has(a.statut)) line.enAttente += 1;
    if (a.action === 'remplacement') line.remplacees += 1;
    if (a.action === 'rattrapage') line.rattrapees += 1;
    teachers.set(a.enseignantId, line);
  }
  const enseignants = [...teachers.values()].sort((a, b) => b.absences - a.absences || a.enseignantNom.localeCompare(b.enseignantNom, 'fr'));
  const depts = new Map<string, MonthlyDepartmentLine>();
  for (const t of enseignants) {
    const d = depts.get(t.departement) || {
      departement: t.departement, absences: 0, seances: 0, confirmees: 0, levees: 0, enAttente: 0, remplacees: 0, rattrapees: 0, enseignants: 0,
    };
    d.absences += t.absences;
    d.seances += t.seances;
    d.confirmees += t.confirmees;
    d.levees += t.levees;
    d.enAttente += t.enAttente;
    d.remplacees += t.remplacees;
    d.rattrapees += t.rattrapees;
    d.enseignants += 1;
    depts.set(t.departement, d);
  }
  const departements = [...depts.values()].sort((a, b) => a.departement.localeCompare(b.departement, 'fr'));
  const totaux = departements.reduce(
    (acc, d) => ({
      absences: acc.absences + d.absences,
      seances: acc.seances + d.seances,
      confirmees: acc.confirmees + d.confirmees,
      levees: acc.levees + d.levees,
      enAttente: acc.enAttente + d.enAttente,
      remplacees: acc.remplacees + d.remplacees,
      rattrapees: acc.rattrapees + d.rattrapees,
      enseignants: acc.enseignants + d.enseignants,
    }),
    { absences: 0, seances: 0, confirmees: 0, levees: 0, enAttente: 0, remplacees: 0, rattrapees: 0, enseignants: 0 },
  );
  return { mois, perimetre, totaux, departements, enseignants };
}
