import { randomUUID } from 'node:crypto';
import type { AuthUser } from '../auth.js';
import type { Memoire, MemoireStatut } from '../../shared/types.js';
import { supabase } from '../supabase.js';
import { HttpError } from '../utils.js';
import { writeAudit } from './audit.js';

function mapMemoire(row: Record<string, unknown>): Memoire {
  return {
    id: String(row.id),
    encadrantId: String(row.encadrant_id),
    etudiantId: String(row.etudiant_id),
    moduleId: row.module_id ? String(row.module_id) : undefined,
    sujet: String(row.sujet ?? ''),
    statut: (row.statut as Memoire['statut']) || 'sujet_propense',
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export async function listMemoires(actor: AuthUser): Promise<Memoire[]> {
  let query = supabase.from('memoires').select('*');
  if (actor.role === 'A2') {
    query = query.eq('encadrant_id', actor.uid);
  }
  const { data, error } = await query;
  if (error) throw new HttpError(500, error.message);
  return (data || []).map((row) => mapMemoire(row as Record<string, unknown>));
}

export async function createMemoire(input: {
  encadrantId: string;
  etudiantId: string;
  moduleId?: string;
  sujet: string;
  actor: AuthUser;
}): Promise<Memoire> {
  const encadrantResponse = await supabase
    .from('users')
    .select('*')
    .eq('id', input.encadrantId)
    .maybeSingle();
  const encadrant = encadrantResponse.data as Record<string, unknown> | null;
  if (!encadrant) throw new HttpError(404, 'Enseignant introuvable.');
  if (String(encadrant.profil) !== 'A2') {
    throw new HttpError(422, 'Encadrement réservé aux enseignants (A2).');
  }

  if (input.actor.uid !== input.encadrantId) {
    const allowed =
      input.actor.role === 'N3' ||
      (input.actor.role === 'N2' && String(encadrant.departement) === input.actor.departement) ||
      (input.actor.role === 'N1' && String(encadrant.departement) === input.actor.departement);
    if (!allowed) {
      throw new HttpError(403, 'Mémoire hors de votre périmètre.');
    }
  }

  const id = `MEMO-${randomUUID()}`;
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from('memoires')
    .insert({
      id,
      encadrant_id: input.encadrantId,
      etudiant_id: input.etudiantId,
      module_id: input.moduleId || null,
      sujet: input.sujet,
      statut: 'sujet_propense',
      created_at: now,
      updated_at: now,
    })
    .select()
    .single();

  if (error) throw new HttpError(500, error.message);
  const memoire = mapMemoire((data || {}) as Record<string, unknown>);
  await writeAudit({
    actor: input.actor,
    action: 'MEMOIRE_CREATED',
    entite: 'memoire',
    entiteId: memoire.id,
    metadata: { encadrantId: input.encadrantId, etudiantId: input.etudiantId, moduleId: input.moduleId, statut: memoire.statut },
  });
  return memoire;
}

export async function advanceMemoire(
  id: string,
  statut: MemoireStatut,
  actor: AuthUser,
): Promise<Memoire> {
  const { data, error } = await supabase
    .from('memoires')
    .update({ statut, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single();

  if (error) throw new HttpError(500, error.message);
  const memoire = mapMemoire((data || {}) as Record<string, unknown>);
  await writeAudit({
    actor,
    action: 'MEMOIRE_JALON_ADVANCED',
    entite: 'memoire',
    entiteId: memoire.id,
    metadata: { encadrantId: memoire.encadrantId, etudiantId: memoire.etudiantId, moduleId: memoire.moduleId, statut: memoire.statut },
  });
  return memoire;
}
