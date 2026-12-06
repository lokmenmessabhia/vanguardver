/** Périmètres de délégation exigés par chaque écriture de l'API (module pur, testable). */
import type { DelegationScope } from '../shared/types.js';

/** Écritures rattachées à chaque périmètre (chemins relatifs à /api). */
const SCOPE_ROUTES: Array<[DelegationScope, RegExp]> = [
  ['edt', /^\/sessions(\/[^/]+(\/(move|replace|rattrapage))?)?$/],
  ['edt', /^\/timetable\//],
  ['edt', /^\/rattrapages\//],
  ['edt', /^\/calendrier(\/|$)/],
  ['emd', /^\/emds(\/|$)/],
  ['absences', /^\/justifications\//],
  ['absences', /^\/exclusions(\/|$)/],
  ['absences', /^\/modules\/[^/]+\/(threshold|attendance-settings)$/],
  ['absences', /^\/progres\/transmit-absences$/],
  ['enseignants', /^\/teacher-absences(\/|$)/],
  ['voeux', /^\/voeux-dept(\/|$)/],
  ['voeux', /^\/voeux\/campagnes(\/|$)/],
  ['voeux', /^\/affectations(\/|$)/],
  ['dettes', /^\/dettes(\/[^/]+)?$/],
  ['parametres', /^\/settings\//],
];

/** Écritures personnelles, toujours permises (elles ne concernent que l'adjoint lui-même). */
const PERSONAL_ROUTES = [/^\/notifications(\/|$)/, /^\/push\//];

/**
 * Périmètre exigé par une requête faite par délégation.
 * - `'read'` : lecture, permise ;
 * - `'personal'` : écriture personnelle, permise ;
 * - un périmètre : écriture permise seulement s'il est délégué ;
 * - `null` : écriture hors des droits délégables (ex. faire l'appel), refusée en mode adjoint.
 */
export function scopeOfRequest(method: string, path: string): DelegationScope | 'read' | 'personal' | null {
  const clean = path.split('?')[0].replace(/\/+$/, '') || '/';
  if (clean.startsWith('/delegations')) return method === 'GET' ? 'read' : null;
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return 'read';
  if (PERSONAL_ROUTES.some((re) => re.test(clean))) return 'personal';
  for (const [scope, re] of SCOPE_ROUTES) if (re.test(clean)) return scope;
  return null;
}

