import path from 'node:path';
import type { NextFunction, Request, RequestHandler, Response } from 'express';

export class HttpError extends Error {
  status: number;
  details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function toMinutes(value: string): number {
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

export function overlaps(
  a: { debut: string; fin: string },
  b: { debut: string; fin: string },
): boolean {
  return toMinutes(a.debut) < toMinutes(b.fin) && toMinutes(b.debut) < toMinutes(a.fin);
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function localDate(value = new Date()): string {
  return value.toISOString().slice(0, 10);
}

export function addDaysIso(value: string, days: number): string {
  const date = new Date(`${value}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function diffDaysIso(fromIso: string, toIso: string): number {
  const from = new Date(`${fromIso}T12:00:00Z`).getTime();
  const to = new Date(`${toIso}T12:00:00Z`).getTime();
  return Math.round((to - from) / 86_400_000);
}

export function minutesToTime(minutes: number): string {
  const normalized = Math.max(0, Math.min(24 * 60, Math.round(minutes)));
  const hours = Math.floor(normalized / 60);
  const rest = normalized % 60;
  return `${String(hours).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

export function displayDate(value: string): string {
  const date = new Date(`${value}T12:00:00`);
  return new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function sessionEnd(session: { jour: string; creneau: { fin: string } }): Date {
  return new Date(`${session.jour}T${session.creneau.fin}:00`);
}

export function safeJoin(root: string, relative: string): string {
  const resolved = path.resolve(root, relative);
  if (!resolved.startsWith(path.resolve(root) + path.sep)) {
    throw new HttpError(400, 'Chemin de fichier invalide.');
  }
  return resolved;
}

export function chunk<T>(items: T[], size = 400): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += size) result.push(items.slice(i, i + size));
  return result;
}

export function semesterLabel(semester: string): string {
  if (semester === '2026-S1') return 'Semestre 1 — 2026/2027';
  return semester;
}

export function withId<T>(id: string, data: unknown): T & { id: string } {
  return Object.assign({}, data, { id }) as T & { id: string };
}
