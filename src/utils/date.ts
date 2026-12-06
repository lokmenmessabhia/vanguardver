import { isStudyDayIso, nextStudyDayIso } from '../../shared/timetable';

export { isStudyDayIso, nextStudyDayIso };

export function isoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function todayIso(): string {
  return isoDate(new Date());
}

export function addDays(date: Date, days: number): Date {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

export function mondayOf(date: Date): Date {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = copy.getDay() || 7;
  copy.setDate(copy.getDate() - day + 1);
  return copy;
}

export function sundayOf(date: Date): Date {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  copy.setDate(copy.getDate() - copy.getDay());
  return copy;
}

/**
 * Returns the Sunday starting the active study week (Sun–Thu).
 * On Friday (5) or Saturday (6), defaults to the upcoming Sunday.
 */
export function studyWeekStart(date: Date): Date {
  const sun = sundayOf(date);
  const day = date.getDay();
  return day === 5 || day === 6 ? addDays(sun, 7) : sun;
}

export function parseIso(value: string): Date {
  return new Date(`${value}T12:00:00`);
}

export function formatLongDate(value: string, locale = 'fr-FR'): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(parseIso(value));
}

export function formatShortDate(value: string, locale = 'fr-FR'): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  }).format(parseIso(value));
}

export function formatMonth(value: string, locale = 'fr-FR'): string {
  return new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
  }).format(parseIso(value));
}

export function isInRange(value: string, start: Date, end: Date): boolean {
  const date = parseIso(value).getTime();
  return date >= start.getTime() && date <= end.getTime();
}

export function weekLabel(start: Date, locale = 'fr-FR'): string {
  const end = addDays(start, 4);
  return `${new Intl.DateTimeFormat(locale, { day: '2-digit', month: 'short' }).format(start)} — ${new Intl.DateTimeFormat(
    locale,
    { day: '2-digit', month: 'short', year: 'numeric' },
  ).format(end)}`;
}

export function weekdayName(value: string, locale = 'fr-FR'): string {
  return new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(parseIso(value));
}
