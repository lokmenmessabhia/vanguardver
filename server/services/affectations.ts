import type { AuthUser } from '../auth.js';
import type {
  AffectationEntry,
  AffectationTeacherRef,
  AffectationType,
  HeuresComplementaires,
  ModuleAffectation,
  Voeu,
} from '../../shared/types.js';
import { supabase } from '../supabase.js';
import { HttpError, toMinutes } from '../utils.js';
import { getModule } from './sessions.js';
import { listVoeuCampaigns, listVoeus } from './voeux.js';

function creneauHeures(creneau: { debut: string; fin: string }): number {
  const minutes = toMinutes(creneau.fin) - toMinutes(creneau.debut);
  return Math.max(0, minutes) / 60;
}

export async function computeModuleAffectation(
  moduleId: string,
  actor: AuthUser,
): Promise<ModuleAffectation> {
  const module = await getModule(moduleId);

  if (actor.role === 'N1' && module.departement !== actor.departement) {
    throw new HttpError(403, 'Module hors de votre département.');
  }
  if (actor.role === 'N2' && module.faculte !== actor.faculte) {
    throw new HttpError(403, 'Module hors de votre périmètre.');
  }
  const campaigns = (await listVoeuCampaigns(actor)).filter(
    (campaign) => campaign.moduleId === moduleId,
  );
  const voeus: Voeu[] = [];
  for (const campaign of campaigns) {
    const items = await listVoeus(campaign.id, actor);
    for (const voeu of items) {
      if (voeu.moduleId === moduleId) voeus.push(voeu);
    }
  }

  const teacherIds = [...new Set(voeus.map((voeu) => voeu.enseignantId))];
  const teacherNames = new Map<string, string>();
  if (teacherIds.length) {
    const { data, error } = await supabase
      .from('users')
      .select('id, nom')
      .in('id', teacherIds);
    if (error) throw new HttpError(500, error.message);
    for (const row of data || []) {
      teacherNames.set(String(row.id), String(row.nom));
    }
  }

  const scheduledByTeacherType = new Map<string, number>();
  const { data: seances, error: seancesError } = await supabase
    .from('seances')
    .select('enseignant_id, type, heure_debut, heure_fin')
    .eq('module_id', moduleId)
    .eq('statut', 'publiee');
  if (seancesError) throw new HttpError(500, seancesError.message);
  for (const seance of seances || []) {
    const key = `${String(seance.enseignant_id)}:${String(seance.type)}`;
    const heures = creneauHeures({
      debut: String(seance.heure_debut).slice(0, 5),
      fin: String(seance.heure_fin).slice(0, 5),
    });
    scheduledByTeacherType.set(key, (scheduledByTeacherType.get(key) || 0) + heures);
  }

  const recap: AffectationEntry[] = [];
  const types: AffectationType[] = ['CM', 'TD', 'TP'];
  for (const type of types) {
    const heures = module.volumes[type === 'CM' ? 'cm' : type === 'TD' ? 'td' : 'tp'];
    if (heures <= 0) continue;
    const typeVoeus = voeus.filter((voeu) => voeu.typeCours === type);
    const enseignants: AffectationTeacherRef[] = typeVoeus.map((voeu) => ({
      enseignantId: voeu.enseignantId,
      enseignantNom: teacherNames.get(voeu.enseignantId) || voeu.enseignantId,
      statut: voeu.statut,
      voeuId: voeu.id,
    }));
    recap.push({
      moduleId,
      moduleIntitule: module.intitule,
      niveau: module.niveau,
      typeCours: type,
      heures,
      enseignants,
    });
  }

  const allocatedByTeacher = new Map<string, number>();
  for (const voeu of voeus) {
    const slot = voeu.creneaux?.[0];
    if (!slot) continue;
    const heures = creneauHeures(slot);
    allocatedByTeacher.set(
      voeu.enseignantId,
      (allocatedByTeacher.get(voeu.enseignantId) || 0) + heures,
    );
  }

  const complementary: HeuresComplementaires[] = [];
  for (const [enseignantId, heures] of allocatedByTeacher) {
    let scheduled = 0;
    for (const [key, value] of scheduledByTeacherType) {
      if (key.startsWith(`${enseignantId}:`)) scheduled += value;
    }
    const heuresComplementaires = Math.max(0, heures - scheduled);
    if (heuresComplementaires > 0) {
      complementary.push({
        enseignantId,
        enseignantNom: teacherNames.get(enseignantId) || enseignantId,
        heuresComplementaires,
      });
    }
  }

  return {
    moduleId,
    moduleIntitule: module.intitule,
    niveau: module.niveau,
    volumes: module.volumes,
    recap,
    heuresComplementaires: complementary,
  };
}
