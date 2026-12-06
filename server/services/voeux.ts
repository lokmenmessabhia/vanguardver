import { randomUUID } from 'node:crypto';
import type { AuthUser } from '../auth.js';
import type { Module, Voeu, VoeuCampaign, VoeuStats } from '../../shared/types.js';
import { mapModule, supabase } from '../supabase.js';
import { canManageDepartment } from '../rbac.js';
import { HttpError } from '../utils.js';
import { writeAudit } from './audit.js';
import { notifyN1Department } from './notifications.js';
import { getModule } from './sessions.js';

export interface VoeuCampaignRecord {
  id: string;
  moduleId: string;
  moduleIntitule?: string;
  ouvertPar: string;
  statut: 'ouverte' | 'closee';
  createdAt: string;
  closedAt: string | null;
}

export interface VoeuRecord {
  id: string;
  campagneId: string;
  enseignantId: string;
  moduleId: string;
  moduleIntitule?: string;
  niveau: string;
  typeCours: 'CM' | 'TD' | 'TP';
  creneaux: { debut: string; fin: string }[];
  contraintes: string;
  statut: string;
  createdAt: string;
  updatedAt: string;
}

function mapVoeuCampaign(row: Record<string, unknown>): VoeuCampaignRecord {
  return {
    id: String(row.id),
    moduleId: String(row.module_id),
    moduleIntitule: row.module_intitule ? String(row.module_intitule) : undefined,
    ouvertPar: String(row.ouvert_par),
    statut: (row.statut as VoeuCampaign['statut']) || 'ouverte',
    createdAt: String(row.created_at),
    closedAt: row.closed_at ? String(row.closed_at) : null,
  };
}

function mapVoeu(row: Record<string, unknown>, module?: Module): VoeuRecord {
  const creneauRaw = Array.isArray(row.creneau)
    ? (row.creneau as Record<string, unknown>[]).map((slot) => ({
        debut: String(slot.debut ?? ''),
        fin: String(slot.fin ?? ''),
      }))
    : [];
  return {
    id: String(row.id),
    campagneId: String(row.campagne_id),
    enseignantId: String(row.enseignant_id),
    moduleId: String(row.module_id),
    moduleIntitule: module?.intitule,
    niveau: String(row.niveau),
    typeCours: (row.type_cours as Voeu['typeCours']) || 'CM',
    creneaux: creneauRaw.filter((slot) => slot.debut && slot.fin),
    contraintes: String(row.contraintes ?? ''),
    statut: String(row.statut ?? 'soumis'),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

async function getModuleById(moduleId: string): Promise<Module> {
  const module = await getModule(moduleId);
  if (!module) throw new HttpError(404, 'Module introuvable.');
  return module;
}

export async function createVoeuCampaign(
  moduleId: string,
  actor: AuthUser,
): Promise<VoeuCampaignRecord> {
  const module = await getModuleById(moduleId);
  if (!canManageDepartment(actor, module.departement)) {
    throw new HttpError(403, 'Seul le chef de département peut ouvrir une campagne.');
  }
  if (module.departement !== actor.departement) {
    throw new HttpError(403, 'Module hors de votre département.');
  }

  const id = `VOEU-CAM-${randomUUID()}`;
  const { data, error } = await supabase
    .from('campagnes_voeux')
    .insert({
      id,
      module_id: moduleId,
      ouvert_par: actor.uid,
      statut: 'ouverte',
      created_at: new Date().toISOString(),
    })
    .select()
    .single();

  if (error) throw new HttpError(500, error.message);
  const campaign = mapVoeuCampaign((data || {}) as Record<string, unknown>);
  await writeAudit({
    actor,
    action: 'VOEU_CAMPAIGN_CREATED',
    entite: 'voeu_campagne',
    entiteId: campaign.id,
    metadata: { moduleId, statut: campaign.statut },
  });
  return campaign;
}

export async function listVoeuCampaigns(user: AuthUser): Promise<VoeuCampaign[]> {
  if (user.role === 'A2') {
    const moduleIds = user.moduleIds || [];
    if (!moduleIds.length) return [];
    const { data, error } = await supabase
      .from('campagnes_voeux')
      .select('*, modules ( id, intitule, departement, faculte, niveau, volume_cm, volume_td, volume_tp, seuil_absence, specialite )')
      .in('module_id', moduleIds)
      .eq('statut', 'ouverte');
    if (error) throw new HttpError(500, error.message);
    const mapped = (data || []).map((row) => {
      const campaign = mapVoeuCampaign(row as Record<string, unknown>);
      const moduleRow = (Array.isArray(row.modules) ? row.modules[0] : row.modules) as Record<string, unknown> | undefined;
      return { ...campaign, moduleIntitule: moduleRow ? String(moduleRow.intitule) : undefined };
    });
    return mapped;
  }

  // N1 (département) · N2 (faculté) · N3 (université) : campagnes dans le périmètre
  // Les campagnes de département (module_id null) sont gérées par voeuxDept.ts.
  const query = supabase
    .from('campagnes_voeux')
    .select('*, modules!inner ( id, intitule, departement, faculte, niveau, volume_cm, volume_td, volume_tp, seuil_absence, specialite )')
    .not('module_id', 'is', null);
  const scopedQuery =
    user.role === 'N1'
      ? query.eq('modules.departement', user.departement || '')
      : user.role === 'N2'
        ? query.eq('modules.faculte', user.faculte || '')
        : query;
  const { data, error } = await scopedQuery;
  if (error) throw new HttpError(500, error.message);
  const mapped = (data || []).map((row) => {
    const campaign = mapVoeuCampaign(row as Record<string, unknown>);
    const moduleRow = (Array.isArray(row.modules) ? row.modules[0] : row.modules) as Record<string, unknown> | undefined;
    return { ...campaign, moduleIntitule: moduleRow ? String(moduleRow.intitule) : undefined };
  });
  return mapped;
};

export async function getVoeuCampaign(id: string): Promise<VoeuCampaignRecord> {
  const { data, error } = await supabase
    .from('campagnes_voeux')
    .select('*, modules ( id, intitule, departement, faculte, niveau, volume_cm, volume_td, volume_tp, seuil_absence, specialite )')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new HttpError(500, error.message);
  if (!data) throw new HttpError(404, 'Campagne de vœux introuvable.');
  const campaign = mapVoeuCampaign(data as Record<string, unknown>);
  const moduleRow = (Array.isArray(data.modules) ? data.modules[0] : data.modules) as Record<string, unknown> | undefined;
  return { ...campaign, moduleIntitule: moduleRow ? String(moduleRow.intitule) : undefined };
}

export async function closeVoeuCampaign(id: string, actor: AuthUser): Promise<VoeuCampaignRecord> {
  const campaign = await getVoeuCampaign(id);
  if (!canManageDepartment(actor, campaign.moduleId)) {
    throw new HttpError(403, 'Seul le chef de département peut fermer une campagne.');
  }
  const { data, error } = await supabase
    .from('campagnes_voeux')
    .update({ statut: 'closee', closed_at: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single();
  if (error) throw new HttpError(500, error.message);
  const updated = mapVoeuCampaign((data || {}) as Record<string, unknown>);
  await writeAudit({
    actor,
    action: 'VOEU_CAMPAIGN_CLOSED',
    entite: 'voeu_campagne',
    entiteId: id,
    metadata: { moduleId: updated.moduleId, statut: updated.statut },
  });
  return updated;
}

export async function listVoeus(campagneId: string, actor?: AuthUser): Promise<VoeuRecord[]> {
  const { data: campaignRow, error: campaignError } = await supabase
    .from('campagnes_voeux')
    .select('module_id')
    .eq('id', campagneId)
    .maybeSingle();
  if (campaignError) throw new HttpError(500, campaignError.message);
  if (!campaignRow) throw new HttpError(404, 'Campagne de vœux introuvable.');
  const moduleId = String((campaignRow as Record<string, unknown>).module_id);
  const module = await getModuleById(moduleId);
  const inScope =
    (actor?.role === 'N1' && module.departement === actor.departement) ||
    (actor?.role === 'N2' && module.faculte === actor.faculte) ||
    actor?.role === 'N3';
  if (!inScope) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const { data, error } = await supabase
    .from('voeux')
    .select('*')
    .eq('campagne_id', campagneId)
    .order('created_at', { ascending: false });
  if (error) throw new HttpError(500, error.message);
  const rows = (data || []) as Record<string, unknown>[];
  const moduleIds = [...new Set(rows.map((row) => String(row.module_id)).filter(Boolean))];
  const modules: Module[] = [];
  for (const moduleId of moduleIds) {
    modules.push(await getModuleById(moduleId));
  }
  const moduleById = new Map(modules.map((module) => [module.id, module]));
  return rows.map((row) => mapVoeu(row, moduleById.get(String(row.module_id))));
}

export async function getVoeuStats(campagneId: string, actor: AuthUser): Promise<VoeuStats> {
  const campaign = await getVoeuCampaign(campagneId);
  const module = await getModuleById(campaign.moduleId);
  const inScope =
    (actor.role === 'N1' && module.departement === actor.departement) ||
    (actor.role === 'N2' && module.faculte === actor.faculte) ||
    actor.role === 'N3';
  if (!inScope) {
    throw new HttpError(403, 'Accès refusé.');
  }
  const submittedRows = await supabase.from('voeux').select('id').eq('campagne_id', campagneId);
  const submitted = (submittedRows.data || []).length;
  const expectedTeachers = (await supabase.from('users').select('id').eq('profil', 'A2').eq('departement', module.departement)).data?.length || 0;
  const taux = expectedTeachers > 0 ? submitted / expectedTeachers : 0;
  return {
    campagneId: campaign.id,
    moduleId: campaign.moduleId,
    moduleIntitule: campaign.moduleIntitule,
    statut: campaign.statut,
    expectedTeachers,
    submitted,
    taux,
  };
}

export async function submitVoeu(input: {
  campagneId: string;
  enseignantId: string;
  moduleId: string;
  niveau: string;
  typeCours: 'CM' | 'TD' | 'TP';
  creneaux?: { debut: string; fin: string }[];
  contraintes?: string;
  actor: AuthUser;
}): Promise<VoeuRecord> {
  const creneaux = input.creneaux || [];
  const contraintes = input.contraintes || '';
  const campaign = await getVoeuCampaign(input.campagneId);
  if (campaign.statut !== 'ouverte') {
    throw new HttpError(409, 'Campagne de vœux fermée.');
  }
  if (input.actor.uid !== input.enseignantId) {
    throw new HttpError(403, 'Un enseignant ne peut soumettre qu’un vœu pour lui-même.');
  }
  if (!(input.actor.moduleIds || []).includes(input.moduleId)) {
    throw new HttpError(403, 'Module hors de vos modules rattachés.');
  }

  const module = await getModuleById(input.moduleId);
  if (module.departement !== input.actor.departement) {
    throw new HttpError(403, 'Module hors de votre département.');
  }

  const duplicate = await supabase
    .from('voeux')
    .select('id')
    .eq('campagne_id', input.campagneId)
    .eq('enseignant_id', input.enseignantId)
    .maybeSingle();
  if (duplicate.data) {
    throw new HttpError(409, 'Un vœu a déjà été soumis pour cette campagne.');
  }

  const id = `VOEU-${randomUUID()}`;
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from('voeux')
    .insert({
      id,
      campagne_id: input.campagneId,
      enseignant_id: input.enseignantId,
      module_id: input.moduleId,
      niveau: input.niveau,
      type_cours: input.typeCours,
      creneau: creneaux,
      contraintes: input.contraintes,
      statut: 'soumis',
      created_at: now,
      updated_at: now,
    })
    .select()
    .single();

  if (error) throw new HttpError(500, error.message);

  const voeu = mapVoeu((data || {}) as Record<string, unknown>, module);
  await writeAudit({
    actor: input.actor,
    action: 'VOEU_SUBMISED',
    entite: 'voeu',
    entiteId: voeu.id,
    metadata: { campagneId: input.campagneId, moduleId: input.moduleId, typeCours: input.typeCours, niveau: input.niveau },
  });
  await notifyN1Department(module.departement, {
    type: 'systeme',
    titre: 'Nouveau vœu enseignant',
    message: `${input.actor.uid} a soumis un vœu pour le module « ${module.intitule} » (${input.typeCours}, niveau ${input.niveau}).`,
    lien: `/voeux?campagne=${input.campagneId}`,
  });
  return voeu;
}
