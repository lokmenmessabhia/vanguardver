import type { Emd, Session } from '../shared/types.js';
import type { MailTable } from './mailFormat.js';

/**
 * Contenu des relances envoyées par le chef de département aux enseignants (fonctions pures).
 * edt : séances de la semaine ; emd : surveillances à venir ; ressources : modules sans support.
 */

export type ReminderKind = 'edt' | 'emd' | 'ressources';
export const REMINDER_KINDS: ReminderKind[] = ['edt', 'emd', 'ressources'];

export interface ReminderMail {
  teacherId: string;
  teacherNom: string;
  subject: string;
  heading: string;
  message: string;
  details: string[];
  /** Même contenu que `details`, en tableau pour l'e-mail. */
  table: MailTable;
  actionLabel: string;
  actionPath: string;
  /** Texte court de la notification dans l'application. */
  notificationTitre: string;
  notificationMessage: string;
}

type DateFormatter = (iso: string) => string;

const byStart = (a: { jour: string; creneau: { debut: string } }, b: { jour: string; creneau: { debut: string } }) =>
  (a.jour + a.creneau.debut).localeCompare(b.jour + b.creneau.debut);

function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    if (!k) continue;
    map.set(k, [...(map.get(k) || []), item]);
  }
  return map;
}

/** Séances de la semaine [weekStart, weekStart + 6] : une relance par enseignant ayant au moins une séance. */
export function buildEdtReminders(params: {
  sessions: Session[];
  weekStart: string;
  names: Map<string, string>;
  longDate: DateFormatter;
}): ReminderMail[] {
  const { sessions, weekStart, names, longDate } = params;
  const relevant = sessions.filter((s) => s.statut === 'publiee' || s.statut === 'rattrapage' || s.statut === 'annulee');
  const mails: ReminderMail[] = [];
  for (const [teacherId, list] of groupBy(relevant, (s) => s.enseignantId)) {
    list.sort(byStart);
    const held = list.filter((s) => s.statut !== 'annulee');
    const cancelled = list.length - held.length;
    const teacherNom = names.get(teacherId) || list[0].enseignantNom || teacherId;
    mails.push({
      teacherId,
      teacherNom,
      subject: `Votre emploi du temps — semaine du ${longDate(weekStart)}`,
      heading: 'Vos séances de la semaine',
      message:
        `Voici vos séances publiées pour la semaine du ${longDate(weekStart)} : ${held.length} séance(s)` +
        (cancelled ? `, et ${cancelled} séance(s) annulée(s).` : '.') +
        ' Pensez à faire l’appel à chaque séance et à le clôturer.',
      details: list.map(
        (s) =>
          `${longDate(s.jour)}, ${s.creneau.debut}–${s.creneau.fin} — ${s.moduleIntitule} (${s.type}) — ${s.groupeLibelle || s.groupeId} — salle ${s.salleCode}` +
          (s.statut === 'annulee' ? ' — ANNULÉE' : s.statut === 'rattrapage' ? ' — rattrapage' : ''),
      ),
      table: {
        columns: ['Date', 'Horaire', 'Module', 'Groupe', 'Salle', 'Statut'],
        nowrap: [1, 4],
        rows: list.map((s) => ({
          cells: [
            longDate(s.jour),
            `${s.creneau.debut}–${s.creneau.fin}`,
            `${s.moduleIntitule} (${s.type})`,
            s.groupeLibelle || s.groupeId,
            s.salleCode,
            s.statut === 'annulee' ? 'ANNULÉE' : s.statut === 'rattrapage' ? 'Rattrapage' : 'Prévue',
          ],
          tone: s.statut === 'annulee' ? ('cancelled' as const) : undefined,
        })),
      },
      actionLabel: 'Voir mon emploi du temps',
      actionPath: '/emploi-du-temps',
      notificationTitre: 'Rappel : emploi du temps de la semaine',
      notificationMessage: `Semaine du ${weekStart} : ${held.length} séance(s) prévue(s), ${cancelled} annulée(s).`,
    });
  }
  return mails.sort((a, b) => a.teacherNom.localeCompare(b.teacherNom, 'fr'));
}

/** Surveillances d'EMD publiées à venir : une relance par surveillant. */
export function buildEmdReminders(params: {
  emds: Emd[];
  today: string;
  names: Map<string, string>;
  longDate: DateFormatter;
}): ReminderMail[] {
  const { emds, today, names, longDate } = params;
  const upcoming = emds.filter((e) => e.statut === 'publiee' && e.jour >= today);
  const bySurveillant = new Map<string, Emd[]>();
  for (const emd of upcoming) {
    emd.surveillants.forEach((uid, index) => {
      bySurveillant.set(uid, [...(bySurveillant.get(uid) || []), emd]);
      if (!names.has(uid) && emd.surveillantsNoms[index]) names.set(uid, emd.surveillantsNoms[index]);
    });
  }
  const mails: ReminderMail[] = [];
  for (const [teacherId, list] of bySurveillant) {
    list.sort(byStart);
    const first = list[0];
    mails.push({
      teacherId,
      teacherNom: names.get(teacherId) || teacherId,
      subject: `Rappel : ${list.length} surveillance(s) d’EMD à venir`,
      heading: 'Vos surveillances d’examens',
      message: `Vous êtes désigné(e) comme surveillant(e) pour ${list.length} épreuve(s). Merci de vous présenter 15 minutes avant le début de chaque épreuve.`,
      details: list.map(
        (e) => `${longDate(e.jour)}, ${e.creneau.debut}–${e.creneau.fin} — ${e.moduleIntitule} (${e.sectionLabel}) — salle(s) ${e.salles.join(', ')} — ${e.effectif} étudiants`,
      ),
      table: {
        columns: ['Date', 'Horaire', 'Épreuve', 'Section', 'Salle(s)', 'Effectif'],
        nowrap: [1, 5],
        rows: list.map((e) => ({
          cells: [longDate(e.jour), `${e.creneau.debut}–${e.creneau.fin}`, e.moduleIntitule, e.sectionLabel, e.salles.join(', '), String(e.effectif)],
        })),
      },
      actionLabel: 'Voir le planning des EMD',
      actionPath: '/emd',
      notificationTitre: 'Rappel : surveillances d’EMD',
      notificationMessage: `${list.length} surveillance(s) à venir. Prochaine : ${first.moduleIntitule} le ${first.jour} à ${first.creneau.debut}.`,
    });
  }
  return mails.sort((a, b) => a.teacherNom.localeCompare(b.teacherNom, 'fr'));
}

/** Modules enseignés sans aucune ressource déposée : une relance par enseignant concerné. */
export function buildResourceReminders(params: {
  sessions: Pick<Session, 'enseignantId' | 'enseignantNom' | 'moduleId' | 'moduleIntitule'>[];
  resourceCountByModule: Map<string, number>;
  names: Map<string, string>;
}): ReminderMail[] {
  const { sessions, resourceCountByModule, names } = params;
  const modulesByTeacher = new Map<string, Map<string, string>>();
  for (const s of sessions) {
    if (!s.enseignantId || (resourceCountByModule.get(s.moduleId) || 0) > 0) continue;
    const modules = modulesByTeacher.get(s.enseignantId) || new Map<string, string>();
    modules.set(s.moduleId, s.moduleIntitule);
    modulesByTeacher.set(s.enseignantId, modules);
    if (!names.has(s.enseignantId) && s.enseignantNom) names.set(s.enseignantId, s.enseignantNom);
  }
  const mails: ReminderMail[] = [];
  for (const [teacherId, modules] of modulesByTeacher) {
    const list = [...modules].sort((a, b) => a[0].localeCompare(b[0]));
    const labels = list.map(([, intitule]) => intitule);
    mails.push({
      teacherId,
      teacherNom: names.get(teacherId) || teacherId,
      subject: list.length === 1 ? `Aucune ressource déposée en ${labels[0]}` : `Aucune ressource déposée dans ${list.length} de vos modules`,
      heading: 'Des étudiants attendent vos supports de cours',
      message:
        'Les étudiants des modules suivants n’ont encore aucun support (cours, TD, TP). Vous pouvez déposer vos fichiers en les glissant sur la page Ressources ; ils sont visibles immédiatement par les étudiants autorisés.',
      details: list.map(([id, intitule]) => `${id} — ${intitule}`),
      table: { columns: ['Code', 'Module'], nowrap: [0], rows: list.map(([id, intitule]) => ({ cells: [id, intitule] })) },
      actionLabel: 'Déposer une ressource',
      actionPath: '/ressources',
      notificationTitre: 'Rappel : ressources à déposer',
      notificationMessage: `Aucune ressource déposée pour : ${labels.join(', ')}.`,
    });
  }
  return mails.sort((a, b) => a.teacherNom.localeCompare(b.teacherNom, 'fr'));
}

/** Clé d'unicité : une relance d'un type par enseignant et par jour. */
export function reminderDedupKey(kind: ReminderKind, today: string): string {
  return `relance_${kind}_${today}`;
}
