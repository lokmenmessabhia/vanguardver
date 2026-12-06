import type { Session } from '../shared/types.js';
import { type SousGroupe, addDaysIsoShared, parseSubgroup, parseWeeklySessionId, sundayOfIso } from '../shared/timetable.js';

/**
 * E-13 : plan de reconduction (fonction pure). Une entrée par série du semestre source, avec son
 * format conservé : hebdomadaire ou une semaine sur deux (semaine A ou B), sous-groupe de TP, TP de 3 h.
 */
export interface ReconductionItem {
  source: Session;
  jour: string;
  recurrence: 'hebdomadaire' | 'quinzaine';
  weeks: number;
  sousGroupe?: SousGroupe;
}

const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

export function planReconduction(sessions: Session[], weekStart: string, semaines: number): ReconductionItem[] {
  const series = new Map<string, Session[]>();
  for (const s of sessions) {
    const parsed = parseWeeklySessionId(s.id);
    if (!parsed) continue; // les séances ponctuelles ne sont pas reconduites
    series.set(parsed.seriesId, [...(series.get(parsed.seriesId) || []), s]);
  }
  if (!series.size) return [];
  // Semaine 1 du semestre source : sert à savoir si une série « une semaine sur deux » tombe en semaine A ou B.
  const sourceStart = sundayOfIso([...series.values()].flat().map((s) => s.jour).sort()[0]);
  const targetStart = sundayOfIso(weekStart);
  const items: ReconductionItem[] = [];
  for (const list of series.values()) {
    const days = [...new Set(list.map((s) => s.jour))].sort();
    const first = list.find((s) => s.jour === days[0])!;
    // Écart entre deux occurrences : 14 jours = une semaine sur deux (série de deux séances au moins).
    const fortnight = days.length > 1 && dayDiff(days[0], days[1]) === 14;
    const weekday = new Date(`${first.jour}T12:00:00Z`).getUTCDay();
    const weekB = fortnight && Math.floor(dayDiff(sourceStart, sundayOfIso(first.jour)) / 7) % 2 === 1;
    items.push({
      source: first,
      jour: addDaysIsoShared(targetStart, weekday + (weekB ? 7 : 0)),
      recurrence: fortnight ? 'quinzaine' : 'hebdomadaire',
      weeks: fortnight ? Math.max(1, Math.ceil((semaines - (weekB ? 1 : 0)) / 2)) : semaines,
      sousGroupe: first.type === 'TP' ? parseSubgroup(first.groupeLibelle) : undefined,
    });
  }
  return items.sort((a, b) => (a.jour + a.source.creneau.debut).localeCompare(b.jour + b.source.creneau.debut));
}
