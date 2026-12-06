import type { AuthUser } from '../auth.js';
import type { Session } from '../../shared/types.js';
import { addDaysIsoShared, sundayOfIso } from '../../shared/timetable.js';
import { fetchAllRows, mapSession, supabase } from '../supabase.js';
import { HttpError } from '../utils.js';
import {
  buildEdtReminders,
  buildEmdReminders,
  buildResourceReminders,
  reminderDedupKey,
  type ReminderKind,
  type ReminderMail,
} from '../reminderContent.js';
import { mapEmd } from './emd.js';
import { emailUserNow, isMailConfigured, longDate } from './mailer.js';
import { notifyUser } from './notifications.js';
import { writeAudit } from './audit.js';

export type ReminderWeek = 'current' | 'next';

export interface ReminderPreviewItem extends ReminderMail {
  alreadySentToday: boolean;
}

export interface ReminderPreview {
  kind: ReminderKind;
  mailConfigured: boolean;
  weekStart?: string;
  recipients: ReminderPreviewItem[];
}

function todayIso(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

function assertChief(actor: AuthUser): string {
  if (actor.role !== 'N1' || !actor.departement) {
    throw new HttpError(403, 'Seul le chef de département peut relancer les enseignants.');
  }
  return actor.departement;
}

async function teacherNames(departement: string): Promise<Map<string, string>> {
  const { data, error } = await supabase.from('users').select('id, nom').eq('profil', 'A2').eq('departement', departement);
  if (error) throw new HttpError(500, error.message);
  return new Map((data || []).map((row) => [String(row.id), String(row.nom)]));
}

async function buildMails(departement: string, kind: ReminderKind, week: ReminderWeek): Promise<{ mails: ReminderMail[]; weekStart?: string }> {
  const names = await teacherNames(departement);
  const today = todayIso();

  if (kind === 'edt') {
    const weekStart = addDaysIsoShared(sundayOfIso(today), week === 'next' ? 7 : 0);
    const weekEnd = addDaysIsoShared(weekStart, 6);
    const rows = await fetchAllRows((from, to) =>
      supabase
        .from('seances')
        .select('*')
        .eq('departement', departement)
        .gte('jour', weekStart)
        .lte('jour', weekEnd)
        .in('statut', ['publiee', 'rattrapage', 'annulee'])
        .order('id')
        .range(from, to),
    );
    const sessions = rows.map((row) => mapSession(row as Record<string, unknown>));
    return { mails: buildEdtReminders({ sessions, weekStart, names, longDate }), weekStart };
  }

  if (kind === 'emd') {
    const { data, error } = await supabase
      .from('emds')
      .select('*')
      .eq('departement', departement)
      .eq('statut', 'publiee')
      .gte('jour', today);
    if (error) throw new HttpError(500, error.message);
    const emds = (data || []).map((row) => mapEmd(row as Record<string, unknown>));
    return { mails: buildEmdReminders({ emds, today, names, longDate }) };
  }

  // Ressources : modules enseignés sur les 90 derniers jours et les 30 prochains.
  const rows = await fetchAllRows((from, to) =>
    supabase
      .from('seances')
      .select('id, enseignant_id, enseignant_nom, module_id, module_intitule')
      .eq('departement', departement)
      .in('statut', ['publiee', 'rattrapage'])
      .gte('jour', addDaysIsoShared(today, -90))
      .lte('jour', addDaysIsoShared(today, 30))
      .order('id')
      .range(from, to),
  );
  const sessions: Pick<Session, 'enseignantId' | 'enseignantNom' | 'moduleId' | 'moduleIntitule'>[] = rows.map((row) => {
    const r = row as Record<string, unknown>;
    return {
      enseignantId: String(r.enseignant_id || ''),
      enseignantNom: String(r.enseignant_nom || ''),
      moduleId: String(r.module_id || ''),
      moduleIntitule: String(r.module_intitule || ''),
    };
  });
  const moduleIds = [...new Set(sessions.map((s) => s.moduleId).filter(Boolean))];
  const resourceCountByModule = new Map<string, number>();
  if (moduleIds.length) {
    const resources = await fetchAllRows((from, to) =>
      supabase.from('ressources').select('id, module_id').in('module_id', moduleIds).order('id').range(from, to),
    );
    for (const row of resources) {
      const id = String((row as Record<string, unknown>).module_id);
      resourceCountByModule.set(id, (resourceCountByModule.get(id) || 0) + 1);
    }
  }
  return { mails: buildResourceReminders({ sessions, resourceCountByModule, names }) };
}

async function alreadySent(teacherIds: string[], kind: ReminderKind): Promise<Set<string>> {
  if (!teacherIds.length) return new Set();
  const { data, error } = await supabase
    .from('notifications')
    .select('user_id')
    .eq('dedup_key', reminderDedupKey(kind, todayIso()))
    .in('user_id', teacherIds);
  if (error) throw new HttpError(500, error.message);
  return new Set((data || []).map((row) => String(row.user_id)));
}

export async function previewTeacherReminders(actor: AuthUser, kind: ReminderKind, week: ReminderWeek): Promise<ReminderPreview> {
  const departement = assertChief(actor);
  const { mails, weekStart } = await buildMails(departement, kind, week);
  const sent = await alreadySent(mails.map((m) => m.teacherId), kind);
  return {
    kind,
    mailConfigured: isMailConfigured(),
    weekStart,
    recipients: mails.map((m) => ({ ...m, alreadySentToday: sent.has(m.teacherId) })),
  };
}

export async function sendTeacherReminders(
  actor: AuthUser,
  kind: ReminderKind,
  week: ReminderWeek,
  teacherIds: string[],
): Promise<{ notified: number; emailed: number; skipped: number; mailConfigured: boolean }> {
  const departement = assertChief(actor);
  const wanted = new Set(teacherIds);
  const { mails } = await buildMails(departement, kind, week);
  const selected = mails.filter((m) => wanted.has(m.teacherId));
  if (!selected.length) throw new HttpError(422, 'Aucun enseignant sélectionné.');
  const sent = await alreadySent(selected.map((m) => m.teacherId), kind);
  const dedupKey = reminderDedupKey(kind, todayIso());

  let notified = 0;
  let emailed = 0;
  for (const mail of selected) {
    if (sent.has(mail.teacherId)) continue;
    await notifyUser(
      mail.teacherId,
      { type: kind === 'emd' ? 'emd' : kind === 'edt' ? 'edt_publie' : 'systeme', titre: mail.notificationTitre, message: mail.notificationMessage, lien: mail.actionPath },
      dedupKey,
    );
    notified += 1;
    if (
      await emailUserNow(mail.teacherId, {
        subject: mail.subject,
        heading: mail.heading,
        message: mail.message,
        details: mail.details,
        table: mail.table,
        actionLabel: mail.actionLabel,
        actionPath: mail.actionPath,
      })
    ) {
      emailed += 1;
    }
  }
  const skipped = selected.length - notified;
  await writeAudit({
    actor,
    action: 'RELANCE_ENSEIGNANTS',
    entite: 'departement',
    entiteId: departement,
    metadata: { type: kind, destinataires: notified, emails: emailed, ignores: skipped },
  });
  return { notified, emailed, skipped, mailConfigured: isMailConfigured() };
}
