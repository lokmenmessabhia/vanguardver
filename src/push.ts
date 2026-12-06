import type { Notification as AppNotification } from '../shared/types';
import { apiFetch } from './api';
import { translateText, type Lang } from './i18n';
import { translateNotificationMessage } from './utils/notificationText';

/**
 * Notifications du navigateur.
 * - Web Push (service worker) : reçues même onglet fermé, dès que l'utilisateur les a autorisées.
 * - Repli : si l'abonnement push est impossible, la notification est affichée localement quand
 *   l'onglet est ouvert mais en arrière-plan.
 */

export type BrowserNotifState = 'unsupported' | 'insecure' | 'default' | 'denied' | 'granted';

let pushActive = false;
let registration: ServiceWorkerRegistration | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((fn) => fn());
}

export function onBrowserNotifChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function browserNotifState(): BrowserNotifState {
  if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator)) return 'unsupported';
  if (!window.isSecureContext) return 'insecure';
  return Notification.permission as BrowserNotifState;
}

export function isPushActive(): boolean {
  return pushActive;
}

export async function registerServiceWorker(): Promise<void> {
  if (browserNotifState() === 'unsupported' || browserNotifState() === 'insecure') return;
  try {
    registration = await navigator.serviceWorker.register('/sw.js');
  } catch {
    registration = null;
  }
}

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function subscribe(): Promise<boolean> {
  if (!('PushManager' in window)) return false;
  const reg = registration || (await navigator.serviceWorker.ready);
  const { publicKey } = await apiFetch<{ publicKey: string }>('/push/public-key');
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
    });
  }
  await apiFetch('/push/subscribe', { method: 'POST', body: JSON.stringify({ subscription: sub.toJSON() }) });
  return true;
}

/** Demande l'autorisation (à appeler depuis un clic) puis abonne l'appareil. */
export async function enableBrowserNotifications(): Promise<BrowserNotifState> {
  const state = browserNotifState();
  if (state === 'unsupported' || state === 'insecure') return state;
  const permission = await Notification.requestPermission();
  if (permission === 'granted') {
    try {
      pushActive = await subscribe();
    } catch {
      pushActive = false; // le repli local prend le relais
    }
  }
  emit();
  return permission as BrowserNotifState;
}

/** Après connexion : si l'autorisation est déjà donnée, (ré)enregistre silencieusement l'appareil. */
export async function syncBrowserNotifications(): Promise<void> {
  if (browserNotifState() !== 'granted') return;
  try {
    pushActive = await subscribe();
  } catch {
    pushActive = false;
  }
  emit();
}

export async function disableBrowserNotifications(): Promise<void> {
  try {
    const reg = registration || (await navigator.serviceWorker.ready);
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      await apiFetch('/push/unsubscribe', { method: 'POST', body: JSON.stringify({ endpoint: sub.endpoint }) });
      await sub.unsubscribe();
    }
  } finally {
    pushActive = false;
    emit();
  }
}

export async function sendTestNotification(): Promise<void> {
  if (pushActive) {
    await apiFetch('/push/test', { method: 'POST' });
    return;
  }
  await showLocal({ id: `test-${Date.now()}`, titre: 'Notifications activées', message: 'Vous recevrez les alertes de R2 Pédagogie.', lien: '/' });
}

async function showLocal(raw: { id: string; titre: string; message: string; lien?: string }): Promise<void> {
  if (browserNotifState() !== 'granted') return;
  // Langue choisie dans l'application (I18nProvider la reporte sur <html lang>).
  const htmlLang = document.documentElement.lang;
  const lang: Lang = htmlLang === 'ar' || htmlLang === 'en' ? htmlLang : 'fr';
  const n = {
    ...raw,
    titre: translateText(raw.titre, lang),
    message: translateNotificationMessage(translateText(raw.message, lang), lang),
  };
  const reg = registration || (await navigator.serviceWorker.getRegistration());
  const options: NotificationOptions = { body: n.message, icon: '/icon-192.png', badge: '/icon-192.png', tag: n.id, data: { url: n.lien || '/' } };
  if (reg) await reg.showNotification(n.titre, options);
  else new Notification(n.titre, options);
}

/** Nouvelle notification reçue en temps réel : repli local si le push n'est pas actif et l'onglet est caché. */
export function notifyInBrowser(n: AppNotification): void {
  if (pushActive || !document.hidden || !browserChannelEnabled) return;
  void showLocal({ id: n.id, titre: n.titre, message: n.message, lien: n.lien });
}

/** N-04 : canal « navigateur » choisi par l'utilisateur (mis à jour par NotificationChannels). */
let browserChannelEnabled = true;
export function setBrowserChannelEnabled(enabled: boolean): void {
  browserChannelEnabled = enabled;
}
