import fs from 'node:fs';
import path from 'node:path';
import webpush from 'web-push';
import { supabase } from '../supabase.js';
import { getNotificationPreferences } from './notificationPreferences.js';
import { HttpError } from '../utils.js';

/**
 * Notifications du navigateur (Web Push).
 * Clés VAPID : variables d'environnement VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY, sinon générées une fois
 * et conservées dans server/.vapid.json (les abonnements restent valides d'un redémarrage à l'autre).
 */
interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

let keys: VapidKeys | null = null;
let disabledReason: string | null = null;

function loadKeys(): VapidKeys | null {
  if (keys || disabledReason) return keys;
  try {
    if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
      keys = { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
    } else {
      const file = path.resolve(process.cwd(), 'server', '.vapid.json');
      if (fs.existsSync(file)) {
        keys = JSON.parse(fs.readFileSync(file, 'utf8')) as VapidKeys;
      } else {
        keys = webpush.generateVAPIDKeys();
        fs.writeFileSync(file, JSON.stringify(keys, null, 2));
        console.log('[push] Clés VAPID générées dans server/.vapid.json');
      }
    }
    webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:pui-r2@localhost', keys.publicKey, keys.privateKey);
  } catch (error) {
    disabledReason = error instanceof Error ? error.message : String(error);
    console.warn(`[push] Notifications du navigateur désactivées : ${disabledReason}`);
    keys = null;
  }
  return keys;
}

export function getPushPublicKey(): string {
  const k = loadKeys();
  if (!k) throw new HttpError(503, 'Notifications du navigateur indisponibles sur ce serveur.');
  return k.publicKey;
}

export async function savePushSubscription(
  userId: string,
  subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
  userAgent?: string,
): Promise<void> {
  const { error } = await supabase.from('push_subscriptions').upsert(
    {
      user_id: userId,
      endpoint: subscription.endpoint,
      p256dh: subscription.keys.p256dh,
      auth: subscription.keys.auth,
      user_agent: userAgent?.slice(0, 300) || null,
    },
    { onConflict: 'endpoint' },
  );
  if (error) throw new HttpError(500, error.message);
}

export async function deletePushSubscription(userId: string, endpoint: string): Promise<void> {
  await supabase.from('push_subscriptions').delete().eq('user_id', userId).eq('endpoint', endpoint);
}

export interface PushPayload {
  id?: string;
  titre: string;
  message: string;
  lien?: string;
  type?: string;
}

/** Envoie la notification sur tous les appareils abonnés de l'utilisateur ; supprime les abonnements expirés. */
export async function sendPushToUser(userId: string, payload: PushPayload): Promise<void> {
  if (!loadKeys()) return;
  if (!(await getNotificationPreferences(userId)).push) return; // N-04 : notifications du navigateur désactivées
  const { data, error } = await supabase
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .eq('user_id', userId);
  if (error || !data?.length) return; // table absente (migration 0018) ou aucun appareil abonné
  const body = JSON.stringify({
    title: payload.titre,
    body: payload.message,
    url: payload.lien || '/',
    tag: payload.id || `${payload.type || 'notif'}-${Date.now()}`,
  });
  await Promise.all(
    data.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: String(sub.endpoint), keys: { p256dh: String(sub.p256dh), auth: String(sub.auth) } },
          body,
          { TTL: 60 * 60 * 24, urgency: 'normal' },
        );
        await supabase.from('push_subscriptions').update({ last_used_at: new Date().toISOString() }).eq('id', sub.id);
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await supabase.from('push_subscriptions').delete().eq('id', sub.id);
        } else {
          console.warn(`[push] Envoi impossible (${status ?? 'erreur réseau'}) pour ${userId}`);
        }
      }
    }),
  );
}
