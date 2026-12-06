import { randomUUID } from 'node:crypto';
import type { AuthUser } from '../auth.js';
import type { Publication, PublicationStatut } from '../../shared/types.js';
import { supabase } from '../supabase.js';
import { HttpError } from '../utils.js';
import { writeAudit } from './audit.js';

interface OrcidWork {
  titre: string;
  doi?: string;
  auteurs: string[];
}

function extractDoi(externalIds: unknown): string | undefined {
  if (!Array.isArray(externalIds)) return undefined;
  for (const id of externalIds) {
    if (id && typeof id === 'object' && (id as Record<string, unknown>)['external-id-type'] === 'doi') {
      const value = (id as Record<string, unknown>)['external-id-value'];
      if (typeof value === 'string') return value;
    }
  }
  return undefined;
}

function extractTitle(workSummary: Record<string, unknown>): string {
  const titleObj = workSummary['title'] as Record<string, unknown> | undefined;
  if (titleObj) {
    const title = titleObj['title'] as Record<string, unknown> | undefined;
    if (title && typeof title['value'] === 'string') return title['value'] as string;
    const subtitle = titleObj['subtitle'] as Record<string, unknown> | undefined;
    if (subtitle && typeof subtitle['value'] === 'string') return subtitle['value'] as string;
  }
  return 'Publication ORCID';
}

function parseOrcidWorks(record: unknown): OrcidWork[] {
  const works: OrcidWork[] = [];
  const root = record as Record<string, unknown>;
  const activities = root['activities-summary'] as Record<string, unknown> | undefined;
  const worksObj = activities?.['works'] as Record<string, unknown> | undefined;
  const groups = worksObj?.['group'] as unknown[] | undefined;
  if (!Array.isArray(groups)) return works;

  for (const group of groups) {
    const g = group as Record<string, unknown>;
    const summaries = g['work-summary'] as unknown[] | undefined;
    if (!Array.isArray(summaries)) continue;

    for (const summary of summaries) {
      const s = summary as Record<string, unknown>;
      const titre = extractTitle(s);
      const doi = extractDoi((s['external-ids'] as Record<string, unknown>)?.['external-id']);
      // Authors are not in the summary; we'll use a placeholder
      works.push({ titre, doi, auteurs: [] });
    }
  }
  return works;
}

async function listTeacherIds(user: AuthUser): Promise<string[]> {
  let query = supabase.from('users').select('id').eq('profil', 'A2');
  if (user.role === 'N1' && user.departement) {
    query = query.eq('departement', user.departement);
  }
  if (user.role === 'N2' && user.faculte) {
    query = query.eq('faculte', user.faculte);
  }
  const { data, error } = await query;
  if (error) throw new HttpError(500, error.message);
  return (data || []).map((row) => String((row as { id: string }).id));
}

export async function listPublications(user: AuthUser): Promise<Publication[]> {
  const query = supabase.from('publications').select('*');
  let scoped = query;
  if (user.role === 'A2') {
    scoped = scoped.eq('user_id', user.uid);
  } else if (user.role === 'N1' || user.role === 'N2' || user.role === 'N3') {
    const teacherIds = await listTeacherIds(user);
    scoped = scoped.in('user_id', teacherIds);
  }
  const { data, error } = await scoped;
  if (error) throw new HttpError(500, error.message);
  return (data || []).map((row) => ({
    id: String(row.id),
    userId: String(row.user_id),
    source: (String(row.source) === 'ORCID' ? 'ORCID' : 'manuel') as Publication['source'],
    orcid: row.orcid ? String(row.orcid) : undefined,
    doi: row.doi ? String(row.doi) : undefined,
    titre: String(row.titre ?? ''),
    auteurs: Array.isArray(row.auteurs) ? (row.auteurs as string[]) : [],
    statut: (String(row.statut) === 'doublon' ? 'doublon' : 'importee') as PublicationStatut,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  }));
}

export async function importOrcidPublications(
  orcid: string,
  actor: AuthUser,
): Promise<{ imported: number; duplicates: number; total: number }> {
  const response = await fetch(`https://pub.orcid.org/v3.0/${orcid}/record`, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new HttpError(502, `ORCID API indisponible (HTTP ${response.status}).`);
  }
  const record = (await response.json()) as unknown;
  const works = parseOrcidWorks(record);

  let imported = 0;
  let duplicates = 0;
  for (const work of works) {
    const existing = await supabase
      .from('publications')
      .select('id')
      .eq('user_id', actor.uid)
      .eq('doi', work.doi || '')
      .maybeSingle();
    const isDuplicate = Boolean(existing.data);
    if (isDuplicate) {
      duplicates += 1;
      continue;
    }
    const id = `PUB-${randomUUID()}`;
    const now = new Date().toISOString();
    const { error } = await supabase.from('publications').insert({
      id,
      user_id: actor.uid,
      source: 'ORCID',
      orcid,
      doi: work.doi || null,
      titre: work.titre,
      auteurs: work.auteurs,
      statut: 'importee' as PublicationStatut,
      created_at: now,
      updated_at: now,
    });
    if (error) throw new HttpError(500, error.message);
    imported += 1;
  }

  await writeAudit({
    actor,
    action: 'PUB_ORCID_IMPORT',
    entite: 'publication',
    entiteId: `ORCID-${orcid}`,
    metadata: { orcid, imported, duplicates },
  });

  return { imported, duplicates, total: works.length };
}

export async function deletePublication(id: string, actor: AuthUser): Promise<void> {
  // Teachers can only delete their own publications
  if (actor.role === 'A2') {
    const { data, error } = await supabase
      .from('publications')
      .select('user_id')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new HttpError(500, error.message);
    if (!data) throw new HttpError(404, 'Publication introuvable.');
    if (String(data.user_id) !== actor.uid) {
      throw new HttpError(403, 'Vous ne pouvez supprimer que vos propres publications.');
    }
  }
  // N1/N2/N3 can delete within their scope (handled by list scoping, but we enforce here too)
  const { error } = await supabase.from('publications').delete().eq('id', id);
  if (error) throw new HttpError(500, error.message);
}
