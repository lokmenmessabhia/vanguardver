import type { AuthUser } from '../auth.js';
import type { AuditLog } from '../../shared/types.js';
import { supabase } from '../supabase.js';
import { HttpError } from '../utils.js';

export async function writeAudit(params: {
  actor: AuthUser;
  action: string;
  entite: string;
  entiteId: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  const { actor, action, entite, entiteId, metadata = {} } = params;
  let nom = actor.email || actor.uid;
  try {
    const { data } = await supabase
      .from('users')
      .select('nom')
      .eq('id', actor.uid)
      .maybeSingle();
    if (data?.nom) nom = String(data.nom);
  } catch {
    // Audit must never block the main action.
  }

  const row = {
    acteur_id: actor.uid,
    acteur_nom: nom,
    action,
    entite,
    entite_id: entiteId,
    metadata,
    delegation_id: actor.delegation?.id || null,
    pour_compte_de_id: actor.delegation?.delegantId || null,
    pour_compte_de_nom: actor.delegation?.delegantNom || null,
    departement: actor.departement || null,
    faculte: actor.faculte || null,
    created_at: new Date().toISOString(),
  };
  const { error } = await supabase.from('audit_logs').insert(row);
  if (error && actor.delegation && /pour_compte_de|delegation_id/.test(error.message)) {
    // Migration 0020 non appliquée : on garde la trace dans les métadonnées.
    const { delegation_id: _d, pour_compte_de_id: _i, pour_compte_de_nom: nomDelegant, ...rest } = row;
    await supabase.from('audit_logs').insert({
      ...rest,
      metadata: { ...metadata, pourCompteDe: nomDelegant, delegationId: actor.delegation.id },
    });
  }
}

export function mapAuditRow(row: Record<string, unknown>): AuditLog {
  return {
    id: String(row.id),
    acteurId: String(row.acteur_id),
    acteurNom: String(row.acteur_nom),
    action: String(row.action),
    entite: String(row.entite),
    entiteId: String(row.entite_id),
    metadata:
      row.metadata && typeof row.metadata === 'object'
        ? (row.metadata as Record<string, unknown>)
        : {},
    createdAt: String(row.created_at),
    delegationId: row.delegation_id ? String(row.delegation_id) : null,
    pourCompteDeId: row.pour_compte_de_id ? String(row.pour_compte_de_id) : null,
    pourCompteDeNom: row.pour_compte_de_nom ? String(row.pour_compte_de_nom) : null,
  };
}

export async function listAuditLogs(
  actor: AuthUser,
  options: { entite?: string; entiteId?: string; limit?: number; delegationOnly?: boolean } = {},
): Promise<AuditLog[]> {
  if (!['N1', 'N2', 'N3'].includes(actor.role)) {
    throw new HttpError(403, 'Journal d’audit réservé aux responsables.');
  }
  const limit = Math.min(200, Math.max(1, options.limit || 80));
  let query = supabase
    .from('audit_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (actor.role === 'N1') {
    if (!actor.departement) throw new HttpError(403, 'Département non configuré.');
    query = query.eq('departement', actor.departement);
  } else if (actor.role === 'N2') {
    if (!actor.faculte) throw new HttpError(403, 'Faculté non configurée.');
    query = query.eq('faculte', actor.faculte);
  }
  if (options.entite) query = query.eq('entite', options.entite);
  if (options.entiteId) query = query.eq('entite_id', options.entiteId);
  if (options.delegationOnly) query = query.not('delegation_id', 'is', null);

  const { data, error } = await query;
  if (error) throw new HttpError(500, error.message);
  return (data || []).map(mapAuditRow);
}
