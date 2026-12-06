import type { Emd, EmdConflict, Session, TimeSlot } from '../shared/types.js';
import { overlaps } from './utils.js';

/** Règles pures des EMD (E-12) : conflits, limite par jour, répartition par salle. */

/** E-12 : nombre maximal d'EMD par jour pour une même section. */
export const MAX_EMD_PER_DAY = 2;

export function evaluateEmdConflicts(params: {
  candidate: { id?: string; jour: string; creneau: TimeSlot; salles: string[]; surveillants: string[]; groupeIds: string[] };
  sessions: Session[];
  emds: Emd[];
  names: Map<string, string>;
  effectif: number;
  capacite: number;
  blockedReason: string | null;
}): EmdConflict[] {
  const { candidate, sessions, emds, names, effectif, capacite, blockedReason } = params;
  const conflicts: EmdConflict[] = [];
  if (blockedReason) conflicts.push({ type: 'calendrier', message: `${candidate.jour} — ${blockedReason}.` });
  if (capacite < effectif) {
    conflicts.push({
      type: 'capacite',
      message: `Capacité insuffisante : ${capacite} places pour ${effectif} étudiants. Ajoutez une salle.`,
    });
  }
  const groupSet = new Set(candidate.groupeIds);
  const slotSessions = sessions.filter((s) => overlaps(s.creneau, candidate.creneau));
  const slotEmds = emds.filter((e) => e.id !== candidate.id && overlaps(e.creneau, candidate.creneau));

  for (const uid of candidate.surveillants) {
    const nom = names.get(uid) || uid;
    const teaching = slotSessions.find((s) => s.enseignantId === uid);
    if (teaching) {
      conflicts.push({
        type: 'surveillant',
        message: `${nom} assure « ${teaching.moduleIntitule} » (${teaching.creneau.debut}–${teaching.creneau.fin}) à ce créneau.`,
      });
    }
    const watching = slotEmds.find((e) => e.surveillants.includes(uid));
    if (watching) {
      conflicts.push({
        type: 'surveillant',
        message: `${nom} surveille déjà l’EMD « ${watching.moduleIntitule} » (${watching.creneau.debut}–${watching.creneau.fin}).`,
      });
    }
  }
  for (const code of candidate.salles) {
    const busy = slotSessions.find((s) => s.salleCode === code);
    if (busy) {
      conflicts.push({
        type: 'salle',
        message: `Salle ${code} occupée par « ${busy.moduleIntitule} » (${busy.groupeLibelle}, ${busy.creneau.debut}–${busy.creneau.fin}).`,
      });
    }
    const busyEmd = slotEmds.find((e) => e.salles.includes(code));
    if (busyEmd) {
      conflicts.push({
        type: 'salle',
        message: `Salle ${code} réservée pour l’EMD « ${busyEmd.moduleIntitule} » (${busyEmd.creneau.debut}–${busyEmd.creneau.fin}).`,
      });
    }
  }
  const sectionClass = slotSessions.find((s) => groupSet.has(s.groupeId));
  if (sectionClass) {
    conflicts.push({
      type: 'section',
      message: `La section a « ${sectionClass.moduleIntitule} » (${sectionClass.type}, ${sectionClass.creneau.debut}–${sectionClass.creneau.fin}) à ce créneau.`,
    });
  }
  const sectionEmd = slotEmds.find((e) => e.groupeIds.some((g) => groupSet.has(g)));
  if (sectionEmd) {
    conflicts.push({
      type: 'section',
      message: `La section passe déjà l’EMD « ${sectionEmd.moduleIntitule} » (${sectionEmd.creneau.debut}–${sectionEmd.creneau.fin}).`,
    });
  }
  // E-12 : au plus MAX_EMD_PER_DAY épreuves par jour et par section.
  const sameDay = emds.filter(
    (e) => e.id !== candidate.id && e.jour === candidate.jour && e.statut !== 'annulee' && e.groupeIds.some((g) => groupSet.has(g)),
  );
  if (sameDay.length >= MAX_EMD_PER_DAY) {
    conflicts.push({
      type: 'section',
      message: `La section a déjà ${sameDay.length} EMD ce jour-là (${sameDay.map((e) => e.moduleIntitule).join(', ')}) : ${MAX_EMD_PER_DAY} maximum par jour.`,
    });
  }
  return conflicts;
}

export interface EmargementRoom {
  salle: string;
  capacite: number;
  etudiants: { id: string; nom: string; groupe: string }[];
}

/** E-12 : répartit les étudiants (ordre alphabétique) dans les salles de l'EMD, au prorata des capacités. */
export function splitStudentsIntoRooms(
  students: { id: string; nom: string; groupe: string }[],
  rooms: { code: string; capacite: number }[],
): EmargementRoom[] {
  const sorted = [...students].sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  const totalCap = rooms.reduce((sum, r) => sum + Math.max(0, r.capacite), 0);
  const result: EmargementRoom[] = [];
  let index = 0;
  rooms.forEach((room, i) => {
    const remaining = sorted.length - index;
    const share = i === rooms.length - 1 || totalCap === 0
      ? remaining
      : Math.min(remaining, room.capacite, Math.round((sorted.length * room.capacite) / totalCap));
    result.push({ salle: room.code, capacite: room.capacite, etudiants: sorted.slice(index, index + share) });
    index += share;
  });
  return result;
}
