import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { HttpError } from '../utils.js';

export interface QrPayload {
  sid: string;
  iat: number;
  exp: number;
  jti: string;
}

/**
 * TTL du jeton QR en secondes. Lu à chaque appel pour rester configurable et
 * testable sans redémarrer le module.
 */
export function getQrTtlSeconds(): number {
  return Number(process.env.QR_TOKEN_TTL_SECONDS || 20); // RG-10 : renouvelé toutes les 20 s
}

function secret(): string {
  return process.env.QR_SECRET || 'dev-only-change-me-in-production';
}

function sign(encoded: string): string {
  return createHmac('sha256', secret()).update(encoded).digest('base64url');
}

export function issueSignedToken(
  sessionId: string,
  ttlSeconds = getQrTtlSeconds(),
): { token: string; payload: QrPayload } {
  const now = Date.now();
  const payload: QrPayload = {
    sid: sessionId,
    iat: now,
    exp: now + ttlSeconds * 1000,
    jti: randomUUID(),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  return { token: `${encoded}.${sign(encoded)}`, payload };
}

export function verifySignedToken(token: string): QrPayload {
  const [encoded, signature] = token.split('.');
  if (!encoded || !signature) throw new HttpError(401, 'Jeton QR invalide.');
  const expected = sign(encoded);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new HttpError(401, 'Jeton QR invalide.');
  }
  let payload: QrPayload;
  try {
    payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as QrPayload;
  } catch {
    throw new HttpError(401, 'Jeton QR invalide.');
  }
  const now = Date.now();
  if (!payload.sid || !payload.exp || payload.exp < now) {
    throw new HttpError(409, 'Jeton QR expiré. Scannez le QR affiché par l’enseignant.');
  }
  if (payload.iat > now + 60_000) {
    throw new HttpError(401, 'Jeton QR invalide.');
  }
  return payload;
}
