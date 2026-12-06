import type { RateSummary, Session } from '../../shared/types';
import { timeToMinutes } from './calendar';
import { addDays, isoDate } from './date';

/** Logique pure du cockpit « Aujourd'hui » (testée sans navigateur). */

export type SessionTiming =
  | { kind: 'live'; minutesLeft: number }
  | { kind: 'today'; minutesUntil: number }
  | { kind: 'tomorrow' }
  | { kind: 'later' };

function minutesOfDay(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

/** Séances réelles : ni brouillon ni annulée. */
export function isActiveSession(session: Session): boolean {
  return session.statut !== 'annulee' && session.statut !== 'brouillon';
}

export function sessionTiming(session: Session, now: Date): SessionTiming | null {
  const today = isoDate(now);
  const nowMin = minutesOfDay(now);
  const start = timeToMinutes(session.creneau.debut);
  const end = timeToMinutes(session.creneau.fin);
  if (session.jour < today) return null;
  if (session.jour === today) {
    if (nowMin >= end) return null;
    if (nowMin >= start) return { kind: 'live', minutesLeft: end - nowMin };
    return { kind: 'today', minutesUntil: start - nowMin };
  }
  if (session.jour === isoDate(addDays(now, 1))) return { kind: 'tomorrow' };
  return { kind: 'later' };
}

function compareSessions(a: Session, b: Session): number {
  return a.jour.localeCompare(b.jour) || a.creneau.debut.localeCompare(b.creneau.debut);
}

/** Séances en cours ou à venir, triées chronologiquement (jamais une séance annulée). */
export function upcomingSessions(sessions: Session[], now: Date): Session[] {
  return sessions
    .filter((session) => isActiveSession(session) && sessionTiming(session, now) !== null)
    .sort(compareSessions);
}

/** Séance « Maintenant / Prochaine » : la séance en cours si elle existe, sinon la suivante. */
export function pickHeroSession(
  sessions: Session[],
  now: Date,
): { session: Session; timing: SessionTiming } | null {
  const list = upcomingSessions(sessions, now);
  const live = list.find((session) => sessionTiming(session, now)?.kind === 'live');
  const session = live || list[0];
  if (!session) return null;
  const timing = sessionTiming(session, now);
  return timing ? { session, timing } : null;
}

/**
 * Séances d'un enseignant dont l'appel n'est pas clôturé : publiées (ou rattrapages),
 * terminées, des `days` derniers jours.
 */
export function sessionsToClose(sessions: Session[], teacherId: string, now: Date, days = 7): Session[] {
  const today = isoDate(now);
  const from = isoDate(addDays(now, -days));
  const nowMin = minutesOfDay(now);
  return sessions
    .filter(
      (session) =>
        session.enseignantId === teacherId &&
        (session.statut === 'publiee' || session.statut === 'rattrapage') &&
        !session.appelClosAt &&
        session.jour >= from &&
        (session.jour < today || (session.jour === today && timeToMinutes(session.creneau.fin) <= nowMin)),
    )
    .sort(compareSessions);
}

export function todaysSessions(sessions: Session[], now: Date): Session[] {
  const today = isoDate(now);
  return sessions.filter((s) => s.jour === today && isActiveSession(s)).sort(compareSessions);
}

/** Absences injustifiées restantes avant l'alerte (RG-12 : alerte au-delà du seuil). */
export function absencesBeforeAlert(summary: Pick<RateSummary, 'seuil' | 'absencesInjustifiees'>): number {
  return Math.max(0, summary.seuil + 1 - summary.absencesInjustifiees);
}

/** Modules suivis en préavis ou en alerte, les plus critiques d'abord. */
export function modulesAtRisk(summaries: RateSummary[]): RateSummary[] {
  return summaries
    .filter((s) => s.comptee !== false && (s.alerte || s.preavis))
    .sort((a, b) => Number(b.alerte) - Number(a.alerte) || b.absencesInjustifiees - a.absencesInjustifiees);
}
