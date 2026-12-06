/**
 * Petites préférences locales (favoris, récents…) rangées dans localStorage, par utilisateur.
 * Tolère la navigation privée (stockage absent ou plein) et le JSON corrompu : on retombe alors
 * sur la valeur par défaut, sans jamais lever d'exception dans l'interface.
 */

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const PREFIX = 'vanguard';

function defaultStorage(): StorageLike | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Clé namespacée : `vanguard:<espace>:<uid>`. */
export function storageKey(namespace: string, userId: string): string {
  return `${PREFIX}:${namespace}:${userId || 'anonyme'}`;
}

export function readJson<T>(
  key: string,
  fallback: T,
  validate: (value: unknown) => value is T,
  storage: StorageLike | null = defaultStorage(),
): T {
  if (!storage) return fallback;
  try {
    const raw = storage.getItem(key);
    if (raw === null) return fallback;
    const parsed: unknown = JSON.parse(raw);
    return validate(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

/** Renvoie false si l'écriture a échoué (quota, mode privé) : l'état reste alors en mémoire. */
export function writeJson(key: string, value: unknown, storage: StorageLike | null = defaultStorage()): boolean {
  if (!storage) return false;
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

// ===== Favoris =====

export function readFavorites(userId: string, storage?: StorageLike | null): string[] {
  return readJson(storageKey('favorites', userId), [], isStringArray, storage === undefined ? defaultStorage() : storage);
}

export function toggleFavorite(userId: string, id: string, storage?: StorageLike | null): string[] {
  const store = storage === undefined ? defaultStorage() : storage;
  const current = readFavorites(userId, store);
  const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
  writeJson(storageKey('favorites', userId), next, store);
  return next;
}

// ===== Récents =====

export interface RecentEntry {
  id: string;
  /** Horodatage (ms) de la dernière ouverture ou du dernier téléchargement. */
  at: number;
}

export const MAX_RECENTS = 20;

function isRecentArray(value: unknown): value is RecentEntry[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as RecentEntry).id === 'string' &&
        typeof (item as RecentEntry).at === 'number' &&
        Number.isFinite((item as RecentEntry).at),
    )
  );
}

export function readRecents(userId: string, storage?: StorageLike | null): RecentEntry[] {
  const list = readJson(storageKey('recents', userId), [], isRecentArray, storage === undefined ? defaultStorage() : storage);
  return [...list].sort((a, b) => b.at - a.at);
}

/** Place l'élément en tête (sans doublon) et garde les MAX_RECENTS plus récents. */
export function recordRecent(
  userId: string,
  id: string,
  now: number = Date.now(),
  storage?: StorageLike | null,
): RecentEntry[] {
  const store = storage === undefined ? defaultStorage() : storage;
  const next = [{ id, at: now }, ...readRecents(userId, store).filter((item) => item.id !== id)].slice(0, MAX_RECENTS);
  writeJson(storageKey('recents', userId), next, store);
  return next;
}
