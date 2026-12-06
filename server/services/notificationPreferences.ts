import { supabase } from '../supabase.js';

/**
 * N-04 : canaux de notification choisis par chaque utilisateur. La notification dans l'application
 * est toujours envoyée (obligatoire) ; l'e-mail et la notification du navigateur sont facultatifs.
 * Stockés dans les métadonnées du compte Supabase Auth (aucune table supplémentaire).
 */
export interface NotificationPreferences {
  email: boolean;
  push: boolean;
}

export const DEFAULT_PREFERENCES: NotificationPreferences = { email: true, push: true };
const CACHE_MS = 60_000;
const cache = new Map<string, { at: number; prefs: NotificationPreferences }>();
const isAuthId = (uid: string) => /^[0-9a-f-]{36}$/i.test(uid);

export function normalizePreferences(value: unknown): NotificationPreferences {
  const v = (value && typeof value === 'object' ? value : {}) as Partial<Record<keyof NotificationPreferences, unknown>>;
  return {
    email: typeof v.email === 'boolean' ? v.email : DEFAULT_PREFERENCES.email,
    push: typeof v.push === 'boolean' ? v.push : DEFAULT_PREFERENCES.push,
  };
}

export async function getNotificationPreferences(uid: string): Promise<NotificationPreferences> {
  if (!isAuthId(uid)) return DEFAULT_PREFERENCES;
  const cached = cache.get(uid);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.prefs;
  try {
    const { data } = await supabase.auth.admin.getUserById(uid);
    const prefs = normalizePreferences(data?.user?.user_metadata?.notificationPreferences);
    cache.set(uid, { at: Date.now(), prefs });
    return prefs;
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export async function saveNotificationPreferences(uid: string, input: unknown): Promise<NotificationPreferences> {
  const prefs = normalizePreferences(input);
  if (!isAuthId(uid)) return prefs;
  const { data } = await supabase.auth.admin.getUserById(uid);
  const metadata = { ...(data?.user?.user_metadata || {}), notificationPreferences: prefs };
  const { error } = await supabase.auth.admin.updateUserById(uid, { user_metadata: metadata });
  if (error) throw new Error(error.message);
  cache.set(uid, { at: Date.now(), prefs });
  return prefs;
}
