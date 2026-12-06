import { supabase } from './supabase';

export class ApiError extends Error {
  status: number;
  details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

const DELEGATION_KEY = 'r2.delegationId';

/** Délégation sous laquelle l'adjoint agit (mode « adjoint »), ou null en mode personnel. */
export function getActingDelegationId(): string | null {
  try {
    return localStorage.getItem(DELEGATION_KEY);
  } catch {
    return null;
  }
}

/** Change de mode puis recharge l'application avec les droits correspondants. */
export function setActingDelegationId(id: string | null): void {
  try {
    if (id) localStorage.setItem(DELEGATION_KEY, id);
    else localStorage.removeItem(DELEGATION_KEY);
  } catch {
    // Stockage indisponible : on reste en mode personnel.
  }
}

function authHeaders(token: string, base?: HeadersInit): Headers {
  const headers = new Headers(base);
  headers.set('Authorization', `Bearer ${token}`);
  const delegationId = getActingDelegationId();
  if (delegationId) headers.set('X-Delegation-Id', delegationId);
  return headers;
}

async function getAccessToken(forceRefresh = false): Promise<string> {
  if (!forceRefresh) {
    const { data } = await supabase.auth.getSession();
    const session = data.session;
    if (session?.access_token) {
      const expiresMs = (session.expires_at ?? 0) * 1000;
      const expiringSoon = expiresMs > 0 && expiresMs < Date.now() + 60_000;
      if (!expiringSoon) {
        return session.access_token;
      }
    }
  }

  const { data: refreshed, error } = await supabase.auth.refreshSession();
  if (!error && refreshed.session?.access_token) {
    void supabase.realtime.setAuth(refreshed.session.access_token);
    return refreshed.session.access_token;
  }

  const { data: fallback } = await supabase.auth.getSession();
  const fallbackToken = fallback.session?.access_token;
  if (!fallbackToken) throw new ApiError(401, 'Vous devez être connecté.');
  return fallbackToken;
}

async function performFetch(
  path: string,
  options: RequestInit,
  token: string,
): Promise<Response> {
  const headers = authHeaders(token, options.headers);
  if (options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(`/api${path}`, { ...options, headers });
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = await getAccessToken(false);
  let response = await performFetch(path, options, token);

  if (response.status === 401) {
    try {
      const refreshedToken = await getAccessToken(true);
      if (refreshedToken !== token) {
        response = await performFetch(path, options, refreshedToken);
      }
    } catch {
      // Keep original 401 response for error handling below.
    }
  }

  const contentType = response.headers.get('content-type') || '';
  const payload = contentType.includes('application/json')
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    const message =
      typeof payload === 'object' && payload && 'error' in payload
        ? String((payload as { error: string }).error)
        : `Erreur ${response.status}`;
    const details =
      typeof payload === 'object' && payload && 'details' in payload
        ? (payload as { details?: unknown }).details
        : undefined;
    throw new ApiError(response.status, message, details);
  }
  return payload as T;
}

/** GET authentifié (même jeton, rafraîchissement et en-tête X-Delegation-Id que apiFetch). */
async function fetchWithAuth(path: string): Promise<Response> {
  const token = await getAccessToken(false);
  let response = await fetch(`/api${path}`, {
    headers: authHeaders(token),
  });
  if (response.status === 401) {
    try {
      const refreshedToken = await getAccessToken(true);
      if (refreshedToken !== token) {
        response = await fetch(`/api${path}`, {
          headers: authHeaders(refreshedToken),
        });
      }
    } catch {
      // Keep original 401 response.
    }
  }
  if (!response.ok) {
    let message = `Téléchargement impossible (${response.status}).`;
    try {
      const payload = await response.json();
      if (payload?.error) message = payload.error;
    } catch {
      // Keep the default message.
    }
    throw new ApiError(response.status, message);
  }
  return response;
}

export async function downloadWithAuth(path: string, filename: string): Promise<void> {
  const response = await fetchWithAuth(path);
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export interface BlobUrlHandle {
  /** URL locale (blob:) : jamais l'URL signée du stockage. */
  url: string;
  /** Type MIME effectivement utilisé pour l'aperçu. */
  mimeType: string;
  size: number;
  revoke: () => void;
}

/**
 * Télécharge un fichier protégé et renvoie une URL d'objet locale pour l'aperçu dans l'application.
 * `mimeType` remplace le type renvoyé par le stockage (souvent application/octet-stream).
 * Appeler `revoke()` quand l'aperçu est fermé.
 */
export async function fetchBlobUrl(
  path: string,
  options: { mimeType?: string } = {},
): Promise<BlobUrlHandle> {
  const response = await fetchWithAuth(path);
  const raw = await response.blob();
  const mimeType =
    options.mimeType || raw.type || response.headers.get('content-type') || 'application/octet-stream';
  const blob = raw.type === mimeType ? raw : new Blob([raw], { type: mimeType });
  const url = URL.createObjectURL(blob);
  let revoked = false;
  return {
    url,
    mimeType,
    size: blob.size,
    revoke: () => {
      if (revoked) return;
      revoked = true;
      URL.revokeObjectURL(url);
    },
  };
}
