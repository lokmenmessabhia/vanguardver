/**
 * Délégation : le chef de département (N1) délègue tout ou partie de ses droits R2 à son adjoint
 * chargé de la pédagogie (un enseignant de son département).
 *
 * Fonctionnement :
 * - l'adjoint choisit d'« agir en tant qu'adjoint » ; le client envoie alors l'en-tête
 *   `X-Delegation-Id` à chaque requête ;
 * - `requireAuth` vérifie la délégation (active, en période, au nom de cet utilisateur) puis fait
 *   agir la requête avec les droits N1 du département délégant, en gardant l'identité réelle ;
 * - les écritures sont filtrées par périmètre (`scopeOfRequest`) ; les lectures du département
 *   restent possibles pour que l'adjoint voie ce qu'il gère ;
 * - le journal enregistre qui a agi et pour le compte de qui (`writeAudit`).
 */
import type { AuthUser } from '../auth.js';
import type { ActingDelegation, Delegation, DelegationScope } from '../../shared/types.js';
import { DELEGATION_SCOPE_LABELS, DELEGATION_SCOPES } from '../../shared/types.js';
import { supabase } from '../supabase.js';
import { HttpError } from '../utils.js';
export { scopeOfRequest } from '../delegationScopes.js';

export const DELEGATION_HEADER = 'x-delegation-id';

export const SCOPE_LABELS = DELEGATION_SCOPE_LABELS;

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function isInForce(row: Record<string, unknown>, day = today()): boolean {
  if (row.statut !== 'active') return false;
  if (String(row.date_debut) > day) return false;
  if (row.date_fin && String(row.date_fin) < day) return false;
  return true;
}

async function namesOf(ids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return new Map();
  const { data } = await supabase.from('users').select('id, nom').in('id', unique);
  return new Map((data || []).map((u) => [String(u.id), String(u.nom)]));
}

function mapDelegation(row: Record<string, unknown>, names: Map<string, string>): Delegation {
  return {
    id: String(row.id),
    departement: String(row.departement),
    delegantId: String(row.delegant_id),
    delegantNom: names.get(String(row.delegant_id)) || String(row.delegant_id),
    delegataireId: String(row.delegataire_id),
    delegataireNom: names.get(String(row.delegataire_id)) || String(row.delegataire_id),
    perimetres: (Array.isArray(row.perimetres) ? row.perimetres : []) as DelegationScope[],
    dateDebut: String(row.date_debut),
    dateFin: row.date_fin ? String(row.date_fin) : null,
    motif: row.motif ? String(row.motif) : null,
    statut: row.statut === 'revoquee' ? 'revoquee' : 'active',
    enVigueur: isInForce(row),
    createdAt: String(row.created_at),
    revokedAt: row.revoked_at ? String(row.revoked_at) : null,
  };
}

async function mapRows(rows: Record<string, unknown>[]): Promise<Delegation[]> {
  const names = await namesOf(rows.flatMap((r) => [String(r.delegant_id), String(r.delegataire_id)]));
  return rows.map((r) => mapDelegation(r, names));
}

/** Délégation demandée par l'en-tête, vérifiée ; null si absente. Lève 403 si invalide. */
export async function resolveActingDelegation(
  realUser: AuthUser,
  delegationId: string,
): Promise<{ user: AuthUser; delegation: ActingDelegation } | null> {
  if (!delegationId) return null;
  const { data: row, error } = await supabase.from('delegations').select('*').eq('id', delegationId).maybeSingle();
  if (error) {
    // Migration 0020 non appliquée : on ignore l'en-tête plutôt que de bloquer l'utilisateur.
    if (/delegations/.test(error.message)) return null;
    throw new HttpError(500, error.message);
  }
  if (!row || String(row.delegataire_id) !== realUser.uid) {
    throw new HttpError(403, 'Délégation introuvable pour ce compte.');
  }
  if (!isInForce(row)) {
    throw new HttpError(403, 'Cette délégation n’est plus en vigueur (révoquée ou hors période).');
  }
  const { data: delegant } = await supabase
    .from('users')
    .select('id, nom, profil, departement, faculte')
    .eq('id', String(row.delegant_id))
    .maybeSingle();
  if (!delegant || delegant.profil !== 'N1') {
    throw new HttpError(403, 'Le délégant n’est plus chef de département.');
  }
  const delegation: ActingDelegation = {
    id: String(row.id),
    delegantId: String(delegant.id),
    delegantNom: String(delegant.nom),
    perimetres: (row.perimetres || []) as DelegationScope[],
    roleReel: realUser.role,
    departementReel: realUser.departement,
  };
  return {
    delegation,
    user: {
      uid: realUser.uid,
      email: realUser.email,
      role: 'N1',
      departement: String(row.departement),
      faculte: String(delegant.faculte || row.faculte || realUser.faculte || ''),
      delegation,
    },
  };
}

/** Délégations reçues et en vigueur (pour proposer le mode « adjoint »). */
export async function listReceivedDelegations(uid: string): Promise<Delegation[]> {
  const { data, error } = await supabase
    .from('delegations')
    .select('*')
    .eq('delegataire_id', uid)
    .eq('statut', 'active')
    .order('created_at', { ascending: false });
  if (error) return []; // migration non appliquée
  return (await mapRows(data || [])).filter((d) => d.enVigueur);
}

function assertChef(actor: AuthUser): string {
  if (actor.delegation) throw new HttpError(403, 'Un adjoint ne peut pas déléguer à son tour.');
  if (actor.role !== 'N1' || !actor.departement) {
    throw new HttpError(403, 'Seul le chef de département gère les délégations.');
  }
  return actor.departement;
}

export async function listDepartmentDelegations(actor: AuthUser): Promise<Delegation[]> {
  const departement = assertChef(actor);
  const { data, error } = await supabase
    .from('delegations')
    .select('*')
    .eq('departement', departement)
    .order('created_at', { ascending: false });
  if (error) throw new HttpError(500, `Délégations indisponibles (migration 0020 appliquée ?) : ${error.message}`);
  return mapRows(data || []);
}

/** Enseignants du département à qui le chef peut déléguer. */
export async function listDelegationCandidates(actor: AuthUser): Promise<Array<{ id: string; nom: string; grade: string | null }>> {
  const departement = assertChef(actor);
  const { data, error } = await supabase
    .from('users')
    .select('id, nom, grade')
    .eq('profil', 'A2')
    .eq('departement', departement)
    .order('nom');
  if (error) throw new HttpError(500, error.message);
  return (data || []).map((u) => ({ id: String(u.id), nom: String(u.nom), grade: u.grade ? String(u.grade) : null }));
}

export async function createDelegation(
  actor: AuthUser,
  input: { delegataireId: string; perimetres: DelegationScope[]; dateDebut?: string; dateFin?: string | null; motif?: string | null },
): Promise<Delegation> {
  const departement = assertChef(actor);
  const perimetres = [...new Set(input.perimetres)].filter((p) => DELEGATION_SCOPES.includes(p));
  if (!perimetres.length) throw new HttpError(422, 'Choisissez au moins un périmètre à déléguer.');
  if (input.delegataireId === actor.uid) throw new HttpError(422, 'Vous ne pouvez pas vous déléguer à vous-même.');

  const { data: target } = await supabase
    .from('users')
    .select('id, nom, profil, departement')
    .eq('id', input.delegataireId)
    .maybeSingle();
  if (!target || target.profil !== 'A2' || target.departement !== departement) {
    throw new HttpError(422, 'L’adjoint doit être un enseignant de votre département.');
  }
  const dateDebut = input.dateDebut || today();
  if (input.dateFin && input.dateFin < dateDebut) throw new HttpError(422, 'La date de fin précède la date de début.');

  // Une seule délégation active par adjoint : la nouvelle remplace l'ancienne.
  const now = new Date().toISOString();
  await supabase
    .from('delegations')
    .update({ statut: 'revoquee', revoked_at: now, revoked_by: actor.uid })
    .eq('departement', departement)
    .eq('delegataire_id', input.delegataireId)
    .eq('statut', 'active');

  const { data, error } = await supabase
    .from('delegations')
    .insert({
      departement,
      faculte: actor.faculte || null,
      delegant_id: actor.uid,
      delegataire_id: input.delegataireId,
      perimetres,
      date_debut: dateDebut,
      date_fin: input.dateFin || null,
      motif: input.motif?.trim() || null,
      statut: 'active',
    })
    .select('*')
    .single();
  if (error) throw new HttpError(500, `Délégation non enregistrée (migration 0020 appliquée ?) : ${error.message}`);
  const [delegation] = await mapRows([data]);
  return delegation;
}

export async function revokeDelegation(actor: AuthUser, id: string): Promise<Delegation> {
  const departement = assertChef(actor);
  const { data: row } = await supabase.from('delegations').select('*').eq('id', id).maybeSingle();
  if (!row || row.departement !== departement) throw new HttpError(404, 'Délégation introuvable.');
  if (row.statut === 'revoquee') throw new HttpError(409, 'Délégation déjà révoquée.');
  const { data, error } = await supabase
    .from('delegations')
    .update({ statut: 'revoquee', revoked_at: new Date().toISOString(), revoked_by: actor.uid })
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw new HttpError(500, error.message);
  const [delegation] = await mapRows([data]);
  return delegation;
}

/** Adjoints en vigueur d'un département, à notifier en plus du chef. */
export async function activeDelegateIds(departement: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('delegations')
    .select('*')
    .eq('departement', departement)
    .eq('statut', 'active');
  if (error) return [];
  return [...new Set((data || []).filter((r) => isInForce(r)).map((r) => String(r.delegataire_id)))];
}
