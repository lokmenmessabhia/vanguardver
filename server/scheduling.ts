/**
 * Règles de planification pures (sans accès base) : calendrier universitaire, grille horaire
 * et conflits liés aux étudiants endettés. Testées dans tests/scheduling.test.ts.
 */
import type { CalendrierPeriode, GrilleHoraire, InscriptionDette, Session, SessionType, TimeSlot } from '../shared/types.js';
import type { ConflictDetail } from '../shared/timetable.js';
import { HttpError, overlaps } from './utils.js';

export interface CalendarContext {
  periodes: CalendrierPeriode[];
  /** Raison du blocage (jour férié ou vacances), ou null si le jour est ouvré. */
  blockedReason(jour: string): string | null;
  isRamadan(jour: string): boolean;
}

export function buildCalendarContext(periodes: CalendrierPeriode[]): CalendarContext {
  const within = (jour: string, p: CalendrierPeriode) => p.dateDebut <= jour && jour <= p.dateFin;
  return {
    periodes,
    blockedReason(jour) {
      const hit = periodes.find((p) => (p.type === 'ferie' || p.type === 'vacances') && within(jour, p));
      return hit ? `${hit.type === 'ferie' ? 'Jour férié' : 'Vacances'} : ${hit.libelle}` : null;
    },
    isRamadan(jour) {
      return periodes.some((p) => p.type === 'ramadan' && within(jour, p));
    },
  };
}

/**
 * Applique la grille du département à un créneau saisi pour une date donnée :
 * - sans grille normale : créneau libre (rétrocompatible) ;
 * - sinon le créneau doit correspondre à un créneau de la grille normale ;
 * - pendant le Ramadan, il est décalé sur le créneau de même rang de la grille Ramadan.
 */
export function resolveSlotForDate(params: {
  creneau: TimeSlot;
  jour: string;
  grilles: { normale: GrilleHoraire | null; ramadan: GrilleHoraire | null };
  calendar: CalendarContext;
}): { creneau: TimeSlot; ramadan: boolean } {
  const { creneau, jour, grilles, calendar } = params;
  const normale = grilles.normale;
  if (!normale) return { creneau, ramadan: false };

  // E-11 : TP de 3 h sur deux créneaux consécutifs de la grille (sans enjamber la pause).
  const double = normale.creneaux.findIndex(
    (slot, i) => slot.debut === creneau.debut && normale.creneaux[i + 1]?.fin === creneau.fin,
  );
  if (double >= 0) {
    const first = normale.creneaux[double];
    const second = normale.creneaux[double + 1];
    if (normale.pause && normale.pause.debut >= first.fin && normale.pause.debut < second.debut) {
      throw new HttpError(422, `Un TP de 3 h ne peut pas enjamber la pause (${normale.pause.debut}–${normale.pause.fin}).`);
    }
    const ram = grilles.ramadan;
    if (calendar.isRamadan(jour) && ram?.creneaux[double] && ram.creneaux[double + 1]) {
      return { creneau: { debut: ram.creneaux[double].debut, fin: ram.creneaux[double + 1].fin }, ramadan: true };
    }
    return { creneau: { debut: first.debut, fin: second.fin }, ramadan: false };
  }

  let index = normale.creneaux.findIndex(
    (slot) => slot.debut === creneau.debut && slot.fin === creneau.fin,
  );
  if (index === -1 && grilles.ramadan) {
    // Saisie directe d'un créneau Ramadan : on retrouve son rang.
    index = grilles.ramadan.creneaux.findIndex(
      (slot) => slot.debut === creneau.debut && slot.fin === creneau.fin,
    );
  }
  if (index === -1) {
    // Glisser-déposer : on aligne sur le créneau de la grille dont le début est le plus proche (≤ 45 min).
    const toMin = (v: string) => Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5));
    let best = -1;
    let bestGap = Infinity;
    normale.creneaux.forEach((slot, i) => {
      const gap = Math.abs(toMin(slot.debut) - toMin(creneau.debut));
      if (gap < bestGap) {
        best = i;
        bestGap = gap;
      }
    });
    if (best >= 0 && bestGap <= 45) index = best;
  }
  if (index === -1) {
    const allowed = normale.creneaux.map((s) => `${s.debut}–${s.fin}`).join(', ');
    throw new HttpError(422, `Le créneau ${creneau.debut}–${creneau.fin} ne fait pas partie de la grille horaire du département (${allowed}).`);
  }
  if (calendar.isRamadan(jour) && grilles.ramadan?.creneaux[index]) {
    return { creneau: grilles.ramadan.creneaux[index], ramadan: true };
  }
  return { creneau: normale.creneaux[index], ramadan: false };
}

/** Un groupe « suit » une séance si c'est la sienne, ou un CM de sa section. */
function groupAttends(
  groupId: string,
  session: { groupeId: string; type: SessionType; sectionKey?: string },
  sectionOf: (groupId: string) => string | undefined,
): boolean {
  if (session.groupeId === groupId) return true;
  if (session.type !== 'CM') return false;
  const sessionSection = session.sectionKey || sectionOf(session.groupeId);
  return Boolean(sessionSection && sessionSection === sectionOf(groupId));
}

/**
 * E-03 / RG-21 : une séance ne doit pas tomber en même temps qu'une séance
 * qu'un étudiant endetté doit suivre (dans son groupe d'origine ou dans son groupe de dette).
 */
export function evaluateDebtConflicts(params: {
  candidate: {
    moduleId: string;
    type: SessionType;
    groupeId: string;
    sectionKey?: string;
    jour: string;
    creneau: TimeSlot;
  };
  existing: Session[];
  debts: InscriptionDette[];
  sectionOf: (groupId: string) => string | undefined;
  excludeIds?: Set<string>;
}): ConflictDetail[] {
  const { candidate, existing, debts, sectionOf, excludeIds } = params;
  if (!debts.length) return [];
  const sameSlot = existing.filter(
    (s) =>
      !excludeIds?.has(s.id) &&
      s.statut !== 'annulee' &&
      s.jour === candidate.jour &&
      overlaps(s.creneau, candidate.creneau),
  );
  if (!sameSlot.length) return [];

  const conflicts: ConflictDetail[] = [];
  const seen = new Set<string>();
  for (const debt of debts) {
    if (!debt.groupeDetteId) continue;

    // (a) La séance candidate fait partie du module de dette suivi par l'étudiant :
    //     elle ne doit pas chevaucher son EDT d'origine.
    if (
      candidate.moduleId === debt.moduleId &&
      groupAttends(debt.groupeDetteId, candidate, sectionOf)
    ) {
      const clash = sameSlot.find(
        (s) => s.moduleId !== debt.moduleId && groupAttends(debt.groupeOrigineId, s, sectionOf),
      );
      if (clash && !seen.has(`${debt.id}:${clash.id}`)) {
        seen.add(`${debt.id}:${clash.id}`);
        conflicts.push({
          type: 'endette',
          message: `Conflit étudiant endetté (${candidate.jour}) : ${debt.etudiantNom} suit « ${debt.moduleIntitule} » en dette mais a « ${clash.moduleIntitule} » (${clash.creneau.debut}–${clash.creneau.fin}) dans son groupe d'origine.`,
          seanceId: clash.id,
          moduleIntitule: clash.moduleIntitule,
          salleCode: clash.salleCode,
          creneau: clash.creneau,
          jour: candidate.jour,
        });
      }
    }

    // (b) La séance candidate concerne le groupe d'origine de l'étudiant :
    //     elle ne doit pas chevaucher ses séances de dette.
    if (
      candidate.moduleId !== debt.moduleId &&
      groupAttends(debt.groupeOrigineId, candidate, sectionOf)
    ) {
      const clash = sameSlot.find(
        (s) => s.moduleId === debt.moduleId && groupAttends(debt.groupeDetteId!, s, sectionOf),
      );
      if (clash && !seen.has(`${debt.id}:${clash.id}`)) {
        seen.add(`${debt.id}:${clash.id}`);
        conflicts.push({
          type: 'endette',
          message: `Conflit étudiant endetté (${candidate.jour}) : ${debt.etudiantNom} doit suivre « ${clash.moduleIntitule} » (dette, ${clash.creneau.debut}–${clash.creneau.fin}) à ce créneau.`,
          seanceId: clash.id,
          moduleIntitule: clash.moduleIntitule,
          salleCode: clash.salleCode,
          creneau: clash.creneau,
          jour: candidate.jour,
        });
      }
    }
  }
  return conflicts;
}

