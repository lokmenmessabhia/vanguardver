import type { Session, TimeSlot } from '../../shared/types';

export const MINUTES_IN_DAY = 24 * 60;
export const DEFAULT_CALENDAR_START = 8 * 60;
export const DEFAULT_CALENDAR_END = 18 * 60;

export interface CalendarBounds {
  start: number;
  end: number;
}

export interface PositionedSession {
  session: Session;
  topMinutes: number;
  heightMinutes: number;
  lane: number;
  laneCount: number;
}

export function timeToMinutes(value: string): number {
  const [hours, minutes] = value.split(':').map((part) => Number(part));
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return 0;
  return Math.min(MINUTES_IN_DAY, Math.max(0, hours * 60 + minutes));
}

export function minutesToTime(total: number): string {
  const clamped = Math.min(MINUTES_IN_DAY - 1, Math.max(0, Math.round(total)));
  const hours = Math.floor(clamped / 60);
  const minutes = clamped % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function snapMinutes(total: number, step = 15): number {
  if (step <= 0) return total;
  return Math.round(total / step) * step;
}

/** Bornes horaires de la semaine, élargies aux séances et arrondies à l’heure. */
export function computeCalendarBounds(
  sessions: Session[],
  fallback: CalendarBounds = { start: DEFAULT_CALENDAR_START, end: DEFAULT_CALENDAR_END },
): CalendarBounds {
  let start = fallback.start;
  let end = fallback.end;
  for (const session of sessions) {
    start = Math.min(start, timeToMinutes(session.creneau.debut));
    end = Math.max(end, timeToMinutes(session.creneau.fin));
  }
  const roundedStart = Math.max(0, Math.floor(start / 60) * 60);
  const roundedEnd = Math.min(
    MINUTES_IN_DAY,
    Math.max(roundedStart + 60, Math.ceil(end / 60) * 60),
  );
  return { start: roundedStart, end: roundedEnd };
}

export function sessionDurationMinutes(session: Session): number {
  return Math.max(
    15,
    timeToMinutes(session.creneau.fin) - timeToMinutes(session.creneau.debut),
  );
}

/**
 * Calcule le créneau cible d’un déplacement en conservant la durée.
 * Retourne null si la séance ne peut pas tenir dans les bornes.
 */
export function moveSessionSlot(
  session: Session,
  targetStartMinutes: number,
  bounds: CalendarBounds,
  step = 15,
): TimeSlot | null {
  const duration = sessionDurationMinutes(session);
  let start = snapMinutes(targetStartMinutes, step);
  if (start + duration > bounds.end) start = bounds.end - duration;
  if (start < bounds.start) start = bounds.start;
  if (start + duration > bounds.end || start < bounds.start) return null;
  return { debut: minutesToTime(start), fin: minutesToTime(start + duration) };
}

/**
 * Répartit les séances qui se chevauchent en colonnes (lanes) pour un jour.
 * Les séances hors chevauchement gardent toute la largeur.
 */
export function layoutDaySessions(sessions: Session[]): PositionedSession[] {
  const sorted = sessions
    .map((session) => ({
      session,
      start: timeToMinutes(session.creneau.debut),
      end: timeToMinutes(session.creneau.fin),
    }))
    .sort((a, b) => a.start - b.start || a.end - b.end);

  const positioned: PositionedSession[] = [];
  let cluster: typeof sorted = [];
  let clusterEnd = -1;

  const flush = () => {
    if (!cluster.length) return;
    const laneEnds: number[] = [];
    const placed = cluster.map((item) => {
      let lane = laneEnds.findIndex((end) => end <= item.start);
      if (lane === -1) {
        lane = laneEnds.length;
        laneEnds.push(item.end);
      } else {
        laneEnds[lane] = item.end;
      }
      return { ...item, lane };
    });
    const laneCount = laneEnds.length;
    for (const item of placed) {
      positioned.push({
        session: item.session,
        topMinutes: item.start,
        heightMinutes: Math.max(15, item.end - item.start),
        lane: item.lane,
        laneCount,
      });
    }
    cluster = [];
    clusterEnd = -1;
  };

  for (const item of sorted) {
    if (cluster.length > 0 && item.start >= clusterEnd) flush();
    cluster.push(item);
    clusterEnd = Math.max(clusterEnd, item.end);
  }
  flush();
  return positioned;
}

export function buildSessionUpdate(
  session: Session,
  jour: string,
  creneau: TimeSlot,
): {
  moduleId: string;
  type: Session['type'];
  groupeId: string;
  enseignantId: string;
  salleCode: string;
  jour: string;
  creneau: TimeSlot;
  semestre: string;
} {
  return {
    moduleId: session.moduleId,
    type: session.type,
    groupeId: session.groupeId,
    enseignantId: session.enseignantId,
    salleCode: session.salleCode,
    jour,
    creneau,
    semestre: session.semestre,
  };
}
