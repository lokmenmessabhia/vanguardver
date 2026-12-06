import { supabase } from '../supabase.js';
import { getNotificationPreferences } from './notificationPreferences.js';
import { renderMailDetails, type MailTable } from '../mailFormat.js';
import { runInBackground } from '../background.js';

export type { MailTable } from '../mailFormat.js';

/**
 * E-mails via EmailJS (https://www.emailjs.com) — utilisés quand une notification ne suffit pas :
 * convocation à une surveillance d'EMD, remplacement à assurer, charge définitive, absence à
 * régulariser, alerte d'absentéisme, décision d'exclusion…
 *
 * Variables d'environnement :
 *   EMAILJS_SERVICE_ID, EMAILJS_TEMPLATE_ID, EMAILJS_PUBLIC_KEY, EMAILJS_PRIVATE_KEY
 *   EMAIL_REDIRECT_TO (facultatif) : tous les e-mails partent vers cette adresse de test, le
 *     destinataire réel est indiqué dans le message (indispensable avec des comptes de démo).
 *   APP_PUBLIC_URL : base des liens « Ouvrir dans R2 Pédagogie ».
 * Dans EmailJS : Account → Security → cocher « Allow EmailJS API for non-browser applications ».
 * Le modèle (template) reçoit : to_email, to_name, subject, heading, message, details,
 * action_url, action_label, original_recipient. `details` est du HTML (tableau ou lignes séparées
 * par <br>, texte échappé) : le modèle l'insère avec {{{details}}}. Voir docs/EMAIL.md.
 */

const ENDPOINT = 'https://api.emailjs.com/api/v1.0/email/send';
let warned = false;

export interface MailContent {
  subject: string;
  heading: string;
  /** Paragraphe principal. */
  message: string;
  /** Lignes de détail (date, lieu, épreuve…), une par ligne. */
  details?: string[];
  /** Tableau (séances, surveillances…) affiché à la place des lignes de détail. */
  table?: MailTable;
  actionLabel?: string;
  /** Chemin dans l'application, ex. « /emd ». */
  actionPath?: string;
}

function config() {
  const serviceId = process.env.EMAILJS_SERVICE_ID;
  const templateId = process.env.EMAILJS_TEMPLATE_ID;
  const publicKey = process.env.EMAILJS_PUBLIC_KEY;
  const privateKey = process.env.EMAILJS_PRIVATE_KEY;
  if (!serviceId || !templateId || !publicKey) return null;
  return { serviceId, templateId, publicKey, privateKey };
}

export function isMailConfigured(): boolean {
  return Boolean(config());
}

async function recipientOf(uid: string): Promise<{ email: string; nom: string } | null> {
  const { data } = await supabase.from('users').select('nom, email').eq('id', uid).maybeSingle();
  let email = data?.email ? String(data.email) : '';
  const nom = data?.nom ? String(data.nom) : '';
  if (!email && /^[0-9a-f-]{36}$/i.test(uid)) {
    // Comptes de connexion : l'adresse est celle du compte Supabase Auth.
    const { data: auth } = await supabase.auth.admin.getUserById(uid);
    email = auth?.user?.email || '';
  }
  return email ? { email, nom } : null;
}

export async function sendEmail(to: { email: string; nom?: string }, content: MailContent): Promise<boolean> {
  const cfg = config();
  if (!cfg) {
    if (!warned) {
      warned = true;
      console.info('[mail] EmailJS non configuré (EMAILJS_*) : les e-mails sont seulement journalisés.');
    }
    console.info(`[mail] (non envoyé) → ${to.email} : ${content.subject}`);
    return false;
  }
  const redirect = process.env.EMAIL_REDIRECT_TO;
  const base = (process.env.APP_PUBLIC_URL || 'http://localhost:5173').replace(/\/$/, '');
  const body = {
    service_id: cfg.serviceId,
    template_id: cfg.templateId,
    user_id: cfg.publicKey,
    ...(cfg.privateKey ? { accessToken: cfg.privateKey } : {}),
    template_params: {
      to_email: redirect || to.email,
      to_name: to.nom || to.email,
      subject: content.subject,
      heading: content.heading,
      message: content.message,
      details: (content.details || []).join('\n'),
      action_url: `${base}${content.actionPath || '/'}`,
      action_label: content.actionLabel || 'Ouvrir R2 Pédagogie',
      original_recipient: redirect ? `${to.nom || ''} <${to.email}>` : '',
    },
  };
  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      console.warn(`[mail] EmailJS ${res.status} pour ${to.email} : ${(await res.text()).slice(0, 200)}`);
      return false;
    }
    return true;
  } catch (error) {
    console.warn(`[mail] Envoi impossible à ${to.email} : ${error instanceof Error ? error.message : error}`);
    return false;
  }
}

/** E-mail à un utilisateur de l'application, sans jamais bloquer ni faire échouer l'action métier. */
export function emailUser(uid: string, content: MailContent): void {
  runInBackground((async () => {
    if (!(await getNotificationPreferences(uid)).email) return; // N-04 : e-mail désactivé par l'utilisateur
    const to = await recipientOf(uid);
    if (!to) return;
    await sendEmail(to, content);
  })());
}

/** Variante attendue : indique si l'e-mail est parti (false si pas d'adresse ou EmailJS absent). */
export async function emailUserNow(uid: string, content: MailContent): Promise<boolean> {
  try {
    if (!(await getNotificationPreferences(uid)).email) return false; // N-04
    const to = await recipientOf(uid);
    if (!to) return false;
    return await sendEmail(to, content);
  } catch {
    return false;
  }
}

/** Date lisible en français : « mardi 16 mars 2027 ». */
export function longDate(iso: string): string {
  return new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}
