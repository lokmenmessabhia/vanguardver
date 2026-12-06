import { createHash } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

/**
 * Protections HTTP de l'API et du site servi par Express :
 * - en-têtes de sécurité (CSP, anti-clickjacking, nosniff…) ;
 * - limitation du nombre de requêtes (par utilisateur connecté, sinon par adresse IP) ;
 * - liste blanche des origines autorisées (CORS).
 */

// ---------------------------------------------------------------------------
// En-têtes de sécurité
// ---------------------------------------------------------------------------

function supabaseOrigins(): string[] {
  const urls = [process.env.VITE_SUPABASE_URL, process.env.SUPABASE_URL].filter(Boolean) as string[];
  const origins = new Set<string>();
  for (const raw of urls) {
    try {
      const url = new URL(raw);
      origins.add(url.origin);
      origins.add(`${url.protocol === 'http:' ? 'ws' : 'wss'}://${url.host}`);
    } catch {
      /* URL invalide : ignorée */
    }
  }
  return [...origins];
}

/** Content-Security-Policy du site : scripts du serveur uniquement, données vers l'API et Supabase. */
export function buildContentSecurityPolicy(extraConnect: string[] = supabaseOrigins()): string {
  const connect = ["'self'", ...extraConnect].join(' ');
  return [
    "default-src 'self'",
    "script-src 'self'",
    // MUI (emotion) injecte ses styles dans des balises <style>.
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    // Pièces justificatives et ressources : liens signés Supabase, aperçus en blob.
    "img-src 'self' data: blob: https:",
    `connect-src ${connect}`,
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    "frame-src 'self' blob: https:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

export function securityHeaders(options: { csp?: string; hsts?: boolean } = {}) {
  const csp = options.csp ?? buildContentSecurityPolicy();
  return (req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Content-Security-Policy', csp);
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    // Caméra autorisée pour ce site seulement (scan du QR Code) ; le reste est coupé.
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), payment=(), usb=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.removeHeader('X-Powered-By');
    // HSTS uniquement derrière HTTPS (sinon le navigateur l'ignore de toute façon).
    if (options.hsts && (req.secure || req.headers['x-forwarded-proto'] === 'https')) {
      res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
    }
    next();
  };
}

// ---------------------------------------------------------------------------
// Limitation du nombre de requêtes
// ---------------------------------------------------------------------------

export interface RateLimitOptions {
  /** Durée de la fenêtre en millisecondes. */
  windowMs: number;
  /** Nombre de requêtes autorisées par fenêtre et par clé. */
  max: number;
  /** Clé de comptage : par défaut l'utilisateur (jeton) ou, à défaut, l'adresse IP. */
  key?: (req: Request) => string;
  /** Message renvoyé en cas de dépassement. */
  message?: string;
  now?: () => number;
}

/**
 * Clé de comptage : un utilisateur connecté est compté sur son jeton (empreinte, jamais le jeton
 * lui-même), pour qu'un amphi entier derrière une même adresse IP ne soit pas bloqué.
 */
export function rateLimitKey(req: Pick<Request, 'headers' | 'ip'>): string {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ') && header.length > 20) {
    return 'u:' + createHash('sha256').update(header.slice(7)).digest('hex').slice(0, 32);
  }
  return 'ip:' + (req.ip || 'inconnue');
}

export function createRateLimiter(options: RateLimitOptions) {
  const { windowMs, max } = options;
  const keyOf = options.key || rateLimitKey;
  const now = options.now || Date.now;
  const message = options.message || 'Trop de requêtes. Patientez un instant avant de réessayer.';
  const hits = new Map<string, { count: number; resetAt: number }>();
  let lastSweep = now();

  const middleware = (req: Request, res: Response, next: NextFunction) => {
    const t = now();
    if (t - lastSweep > windowMs) {
      for (const [k, v] of hits) if (v.resetAt <= t) hits.delete(k);
      lastSweep = t;
    }
    const key = keyOf(req);
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= t) {
      entry = { count: 0, resetAt: t + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;
    const remaining = Math.max(0, max - entry.count);
    res.setHeader('RateLimit-Limit', String(max));
    res.setHeader('RateLimit-Remaining', String(remaining));
    res.setHeader('RateLimit-Reset', String(Math.ceil((entry.resetAt - t) / 1000)));
    if (entry.count > max) {
      res.setHeader('Retry-After', String(Math.ceil((entry.resetAt - t) / 1000)));
      res.status(429).json({ error: message });
      return;
    }
    next();
  };
  return Object.assign(middleware, { reset: () => hits.clear() });
}

// ---------------------------------------------------------------------------
// CORS : origines autorisées
// ---------------------------------------------------------------------------

export function isLanOrLocalHost(host: string): boolean {
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]') return true;
  if (host.startsWith('192.168.') || host.startsWith('10.')) return true;
  const match172 = /^172\.(\d+)\./.exec(host);
  if (match172) {
    const second = Number(match172[1]);
    return second >= 16 && second <= 31;
  }
  return false;
}

/**
 * Une origine est acceptée si :
 * - c'est le site lui-même (même hôte que la requête) ;
 * - elle figure dans APP_ORIGIN ou correspond à APP_PUBLIC_URL ;
 * - c'est une adresse locale ou du réseau local (développement, démo en salle).
 * Toute autre origine est refusée, même si APP_ORIGIN est vide.
 */
export function createOriginChecker(config: { allowed: string[]; publicUrl?: string; allowLan?: boolean }) {
  const allowed = new Set(config.allowed.map((o) => o.replace(/\/$/, '')));
  if (config.publicUrl) {
    try {
      allowed.add(new URL(config.publicUrl).origin);
    } catch {
      /* APP_PUBLIC_URL invalide : ignorée */
    }
  }
  const allowLan = config.allowLan ?? true;
  return (origin: string | undefined, requestHost?: string): boolean => {
    if (!origin) return true; // même origine (GET) ou client hors navigateur : pas de CORS en jeu
    let url: URL;
    try {
      url = new URL(origin);
    } catch {
      return false;
    }
    if (allowed.has(url.origin)) return true;
    if (requestHost && url.host === requestHost) return true;
    return allowLan && isLanOrLocalHost(url.hostname);
  };
}
