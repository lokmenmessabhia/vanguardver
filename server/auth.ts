import type { NextFunction, Request, Response } from 'express';
import type { ActingDelegation, AuthClaims, Role } from '../shared/types.js';
import { supabase } from './supabase.js';
import { DELEGATION_HEADER, resolveActingDelegation, scopeOfRequest, SCOPE_LABELS } from './services/delegations.js';
import { HttpError } from './utils.js';

export interface AuthUser extends AuthClaims {
  uid: string;
  email?: string;
  nom?: string;
  /** Présent quand l'utilisateur agit comme adjoint du chef de département (droits délégués). */
  delegation?: ActingDelegation;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const [, payload] = token.split('.');
    if (!payload) return null;
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!token) {
      res.status(401).json({ error: 'Authentification requise.' });
      return;
    }

    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data.user) {
      const payload = decodeJwtPayload(token);
      const serverUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
      const iss = typeof payload?.iss === 'string' ? payload.iss : '';
      const exp = typeof payload?.exp === 'number' ? payload.exp : 0;

      console.warn('[auth] getUser rejected token:', {
        reason: error?.message || 'no user',
        iss,
        serverUrl,
        nowSec: Math.floor(Date.now() / 1000),
        exp,
      });

      if (iss && serverUrl && !iss.startsWith(serverUrl)) {
        res.status(401).json({
          error:
            'Session invalide : le navigateur est connecté à un autre projet Supabase. Reconnectez-vous.',
        });
        return;
      }
      if (exp && exp < Math.floor(Date.now() / 1000)) {
        res.status(401).json({ error: 'Session expirée. Reconnectez-vous.' });
        return;
      }
      res.status(401).json({ error: 'Session invalide ou expirée.' });
      return;
    }

    const claims = (data.user.app_metadata || {}) as Partial<AuthClaims>;
    const role = claims.role as Role | undefined;
    if (!role) {
      res.status(403).json({ error: 'Profil non configuré.' });
      return;
    }

    req.user = {
      uid: data.user.id,
      email: data.user.email,
      role,
      departement: claims.departement,
      faculte: claims.faculte,
      groupeIds: Array.isArray(claims.groupeIds) ? claims.groupeIds : undefined,
      moduleIds: Array.isArray(claims.moduleIds) ? claims.moduleIds : undefined,
    };

    // Mode « adjoint » : droits du chef de département délégant, limités aux périmètres délégués.
    const delegationId = String(req.headers[DELEGATION_HEADER] || '').trim();
    if (delegationId) {
      try {
        const acting = await resolveActingDelegation(req.user, delegationId);
        if (acting) {
          const scope = scopeOfRequest(req.method, req.path);
          if (scope === null) {
            res.status(403).json({
              error: 'Action impossible en mode adjoint : elle ne fait pas partie des droits délégables. Repassez en mode personnel.',
            });
            return;
          }
          if (scope !== 'read' && scope !== 'personal' && !acting.delegation.perimetres.includes(scope)) {
            res.status(403).json({
              error: `Périmètre non délégué : « ${SCOPE_LABELS[scope]} ». Demandez au chef de département de l’ajouter à votre délégation.`,
            });
            return;
          }
          req.user = acting.user;
        }
      } catch (err) {
        if (err instanceof HttpError) {
          res.status(err.status).json({ error: err.message, code: 'delegation_invalide' });
          return;
        }
        throw err;
      }
    }
    next();
  } catch {
    res.status(401).json({ error: 'Session invalide ou expirée.' });
  }
}

export function requireRole(...roles: Role[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user || !roles.includes(req.user.role)) {
      res.status(403).json({ error: 'Action non autorisée pour ce profil.' });
      return;
    }
    next();
  };
}

export function requireDepartmentScope(req: Request, res: Response): boolean {
  if (!req.user?.departement) {
    res.status(403).json({ error: 'Département non configuré.' });
    return false;
  }
  return true;
}
