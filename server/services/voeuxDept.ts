import type { AuthUser } from '../auth.js';
import type {
  Affectation,
  AffectationOverview,
  ChargeEnseignant,
  Module,
  SessionType,
  VoeuCampaignDept,
  VoeuChoix,
  VoeuTeacherStatus,
} from '../../shared/types.js';
import { formatSectionLabel, getSectionKey } from '../../shared/timetable.js';
import { mapGroup, mapModule, supabase } from '../supabase.js';
import { canManageDepartment } from '../rbac.js';
import { HttpError } from '../utils.js';
import { writeAudit } from './audit.js';
import { notifyN1Department, notifyN2Faculty, notifyUser } from './notifications.js';
import { listFacultyDepartments, loadCharges, loadPonderations } from './settings.js';
import { emailUser, longDate } from './mailer.js';

/** Charge de référence appliquée quand le grade de l'enseignant n'est pas paramétré. */
const FALLBACK_CHARGE = 9;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function mapCampaign(row: Record<string, unknown>): VoeuCampaignDept {
  return {
    id: String(row.id),
    titre: String(row.titre || 'Campagne de vœux'),
    departement: String(row.departement || ''),
    semestre: String(row.semestre || ''),
    dateLimite: row.date_limite ? String(row.date_limite) : null,
    dateOuverture: row.date_ouverture ? String(row.date_ouverture) : null,
    statut: row.statut as VoeuCampaignDept['statut'],
    affectationStatut: (row.affectation_statut as VoeuCampaignDept['affectationStatut']) || 'aucune',
    relanceAt: row.relance_at ? String(row.relance_at) : null,
    createdAt: String(row.created_at),
    closedAt: row.closed_at ? String(row.closed_at) : null,
    validatedAt: row.validated_at ? String(row.validated_at) : null,
  };
}

function mapChoix(row: Record<string, unknown>, modules: Map<string, Module>): VoeuChoix {
  return {
    id: String(row.id),
    moduleId: String(row.module_id),
    moduleIntitule: modules.get(String(row.module_id))?.intitule,
    typeCours: row.type_cours as SessionType,
    rang: Number(row.rang ?? 1),
    creneaux: Array.isArray(row.creneau)
      ? (row.creneau as Record<string, unknown>[]).map((s) => ({ debut: String(s.debut), fin: String(s.fin) }))
      : [],
    contraintes: String(row.contraintes ?? ''),
  };
}

function mapAffectation(row: Record<string, unknown>): Affectation {
  return {
    id: String(row.id),
    campagneId: String(row.campagne_id),
    moduleId: String(row.module_id),
    moduleIntitule: String(row.module_intitule),
    type: row.type as SessionType,
    cible: String(row.cible),
    cibleLibelle: String(row.cible_libelle),
    heuresHebdo: Number(row.heures_hebdo),
    enseignantId: row.enseignant_id ? String(row.enseignant_id) : null,
    enseignantNom: row.enseignant_nom ? String(row.enseignant_nom) : null,
    vacataire: Boolean(row.vacataire),
    origine: row.origine as Affectation['origine'],
    rangVoeu: row.rang_voeu === null || row.rang_voeu === undefined ? null : Number(row.rang_voeu),
    statut: row.statut as Affectation['statut'],
  };
}

async function getCampaign(id: string): Promise<VoeuCampaignDept> {
  const { data, error } = await supabase.from('campagnes_voeux').select('*').eq('id', id).maybeSingle();
  if (error) throw new HttpError(500, error.message);
  if (!data || !data.departement || data.module_id) throw new HttpError(404, 'Campagne introuvable.');
  return mapCampaign(data);
}

async function assertCanRead(campaign: VoeuCampaignDept, actor: AuthUser): Promise<void> {
  if (actor.role === 'N3') return;
  if (actor.role === 'N1' || actor.role === 'A2') {
    if (actor.departement === campaign.departement) return;
  }
  if (actor.role === 'N2') {
    const depts = await listFacultyDepartments(actor.faculte);
    if (depts.includes(campaign.departement)) return;
  }
  throw new HttpError(403, 'Campagne hors de votre périmètre.');
}

function assertManager(campaign: VoeuCampaignDept, actor: AuthUser): void {
  if (!canManageDepartment(actor, campaign.departement)) {
    throw new HttpError(403, 'Action réservée au chef de département.');
  }
}

async function loadDeptModules(departement: string): Promise<Module[]> {
  const { data, error } = await supabase.from('modules').select('*').eq('departement', departement).order('niveau').order('intitule');
  if (error) throw new HttpError(500, error.message);
  return (data || []).map(mapModule);
}

async function loadDeptTeachers(departement: string): Promise<{ id: string; nom: string; grade: string | null }[]> {
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .eq('profil', 'A2')
    .eq('departement', departement)
    .order('nom');
  if (error) throw new HttpError(500, error.message);
  return (data || []).map((row) => ({ id: String(row.id), nom: String(row.nom), grade: row.grade ? String(row.grade) : null }));
}

export async function listDeptCampaigns(actor: AuthUser): Promise<VoeuCampaignDept[]> {
  let query = supabase
    .from('campagnes_voeux')
    .select('*')
    .is('module_id', null)
    .order('created_at', { ascending: false });
  if (actor.role === 'N1' || actor.role === 'A2') query = query.eq('departement', actor.departement || '');
  else if (actor.role === 'N2') query = query.in('departement', await listFacultyDepartments(actor.faculte));
  else if (actor.role !== 'N3') throw new HttpError(403, 'Accès réservé.');
  const { data, error } = await query;
  if (error) throw new HttpError(500, error.message);
  return (data || []).map(mapCampaign);
}

export async function createDeptCampaign(
  input: { titre: string; semestre: string; dateLimite?: string | null; dateOuverture?: string | null },
  actor: AuthUser,
): Promise<VoeuCampaignDept> {
  const departement = actor.departement || '';
  if (!canManageDepartment(actor, departement)) throw new HttpError(403, 'Seul le chef de département ouvre une campagne de vœux.');
  const { data: open } = await supabase
    .from('campagnes_voeux')
    .select('id')
    .is('module_id', null)
    .eq('departement', departement)
    .eq('semestre', input.semestre)
    .eq('statut', 'ouverte')
    .limit(1);
  if (open?.length) throw new HttpError(409, 'Une campagne est déjà ouverte pour ce semestre.');

  const { data, error } = await supabase
    .from('campagnes_voeux')
    .insert({
      module_id: null,
      departement,
      semestre: input.semestre,
      titre: input.titre,
      date_limite: input.dateLimite || null,
      date_ouverture: input.dateOuverture || new Date().toISOString().slice(0, 10),
      ouvert_par: actor.uid,
      statut: 'ouverte',
    })
    .select('*')
    .single();
  if (error) throw new HttpError(500, error.message);
  const campaign = mapCampaign(data);
  const teachers = await loadDeptTeachers(departement);
  await Promise.all(
    teachers.map((t) =>
      notifyUser(t.id, {
        type: 'voeux',
        titre: 'Campagne de vœux ouverte',
        message: `« ${campaign.titre} » est ouverte${campaign.dateLimite ? ` jusqu’au ${campaign.dateLimite}` : ''}. Remplissez votre fiche de vœux.`,
        lien: '/voeux',
      }),
    ),
  );
  for (const t of teachers) {
    emailUser(t.id, {
      subject: `Campagne de vœux ouverte — ${campaign.titre}`,
      heading: 'Remplissez votre fiche de vœux',
      message: `Le chef de département a ouvert la campagne de vœux du ${departement}. Classez au moins 3 choix (matière, type CM/TD/TP) et indiquez vos créneaux indisponibles.`,
      details: [campaign.dateLimite ? `Date limite : ${longDate(campaign.dateLimite)}` : 'Pas de date limite fixée'],
      actionLabel: 'Remplir ma fiche',
      actionPath: '/voeux',
    });
  }
  await writeAudit({ actor, action: 'VOEUX_CAMPAGNE_OUVERTE', entite: 'voeu_campagne', entiteId: campaign.id, metadata: input });
  return campaign;
}

export async function getCampaignDetail(id: string, actor: AuthUser): Promise<{
  campagne: VoeuCampaignDept;
  modules: Module[];
  enseignants: VoeuTeacherStatus[];
  maFiche: VoeuChoix[];
  mesIndisponibles: { jour: number; debut: string; fin: string }[];
}> {
  const campagne = await getCampaign(id);
  await assertCanRead(campagne, actor);
  const [modules, teachers, { data: voeuRows, error }] = await Promise.all([
    loadDeptModules(campagne.departement),
    loadDeptTeachers(campagne.departement),
    supabase.from('voeux').select('*').eq('campagne_id', id).order('rang'),
  ]);
  if (error) throw new HttpError(500, error.message);
  const moduleMap = new Map(modules.map((m) => [m.id, m]));
  const rows = voeuRows || [];
  const countByTeacher = new Map<string, number>();
  for (const row of rows) countByTeacher.set(String(row.enseignant_id), (countByTeacher.get(String(row.enseignant_id)) || 0) + 1);
  const enseignants: VoeuTeacherStatus[] =
    actor.role === 'A2'
      ? []
      : teachers.map((t) => ({
          enseignantId: t.id,
          enseignantNom: t.nom,
          grade: t.grade,
          choix: countByTeacher.get(t.id) || 0,
          soumis: (countByTeacher.get(t.id) || 0) > 0,
        }));
  const mine = rows.filter((r) => String(r.enseignant_id) === actor.uid);
  const maFiche = mine.map((r) => mapChoix(r, moduleMap));
  const mesIndisponibles = Array.isArray(mine[0]?.indisponibles) ? (mine[0].indisponibles as { jour: number; debut: string; fin: string }[]) : [];
  return { campagne, modules, enseignants, maFiche, mesIndisponibles };
}

/** V-02 : fiche de vœux de l'enseignant (remplace la précédente tant que la campagne est ouverte). */
export async function submitFiche(
  id: string,
  choix: { moduleId: string; typeCours: SessionType; rang: number; creneaux: { debut: string; fin: string }[]; contraintes: string }[],
  actor: AuthUser,
  indisponibles: { jour: number; debut: string; fin: string }[] = [],
): Promise<VoeuChoix[]> {
  // RG-17 : au moins 3 choix classés.
  if (choix.length < 3) throw new HttpError(422, 'RG-17 La fiche de vœux doit contenir au moins 3 choix classés.');
  const campagne = await getCampaign(id);
  if (actor.role !== 'A2' || actor.departement !== campagne.departement) {
    throw new HttpError(403, 'Seuls les enseignants du département remplissent cette fiche.');
  }
  if (campagne.statut !== 'ouverte') throw new HttpError(409, 'La campagne est clôturée.');
  const today = new Date().toISOString().slice(0, 10);
  if (campagne.dateLimite && campagne.dateLimite < today) {
    throw new HttpError(409, `La date limite (${campagne.dateLimite}) est dépassée.`);
  }
  const modules = new Map((await loadDeptModules(campagne.departement)).map((m) => [m.id, m]));
  const seen = new Set<string>();
  for (const c of choix) {
    const mod = modules.get(c.moduleId);
    if (!mod) throw new HttpError(422, 'Module hors du département.');
    const volume = c.typeCours === 'CM' ? mod.volumes.cm : c.typeCours === 'TD' ? mod.volumes.td : mod.volumes.tp;
    if (volume <= 0) throw new HttpError(422, `« ${mod.intitule} » n’a pas de ${c.typeCours}.`);
    const key = `${c.moduleId}:${c.typeCours}`;
    if (seen.has(key)) throw new HttpError(422, `Vœu en double : ${mod.intitule} (${c.typeCours}).`);
    seen.add(key);
  }

  const { error: delError } = await supabase.from('voeux').delete().eq('campagne_id', id).eq('enseignant_id', actor.uid);
  if (delError) throw new HttpError(500, delError.message);
  if (choix.length) {
    const now = new Date().toISOString();
    const { error } = await supabase.from('voeux').insert(
      choix.map((c) => ({
        campagne_id: id,
        enseignant_id: actor.uid,
        module_id: c.moduleId,
        niveau: modules.get(c.moduleId)!.niveau,
        type_cours: c.typeCours,
        rang: c.rang,
        creneau: c.creneaux,
        contraintes: c.contraintes,
        indisponibles,
        statut: 'soumis',
        created_at: now,
        updated_at: now,
      })),
    );
    if (error) throw new HttpError(500, error.message);
  }
  await writeAudit({ actor, action: 'VOEUX_FICHE_SOUMISE', entite: 'voeu_campagne', entiteId: id, metadata: { choix: choix.length, indisponibles: indisponibles.length } });
  // M4 : « Fiche de vœux soumise » → chef de département.
  const { data: me } = await supabase.from('users').select('nom').eq('id', actor.uid).maybeSingle();
  await notifyN1Department(campagne.departement, {
    type: 'voeux',
    titre: 'Fiche de vœux soumise',
    message: `${me?.nom || 'Un enseignant'} a soumis sa fiche (${choix.length} choix) pour « ${campagne.titre} ».`,
    lien: '/voeux',
  });
  return (await getCampaignDetail(id, actor)).maFiche;
}

/** V-03 : relance des enseignants qui n'ont pas encore rempli leur fiche. */
export async function remindTeachers(id: string, actor: AuthUser): Promise<{ relances: number }> {
  const campagne = await getCampaign(id);
  assertManager(campagne, actor);
  if (campagne.statut !== 'ouverte') throw new HttpError(409, 'La campagne est clôturée.');
  const detail = await getCampaignDetail(id, actor);
  const pending = detail.enseignants.filter((t) => !t.soumis);
  await Promise.all(
    pending.map((t) =>
      notifyUser(t.enseignantId, {
        type: 'voeux',
        titre: 'Relance : fiche de vœux',
        message: `Votre fiche de vœux pour « ${campagne.titre} » n’est pas encore remplie${campagne.dateLimite ? ` (date limite : ${campagne.dateLimite})` : ''}.`,
        lien: '/voeux',
      }),
    ),
  );
  for (const t of pending) {
    emailUser(t.enseignantId, {
      subject: `Relance : fiche de vœux à remplir — ${campagne.titre}`,
      heading: 'Votre fiche de vœux n’est pas encore remplie',
      message: 'Sans fiche, vos enseignements seront affectés sans tenir compte de vos préférences.',
      details: [campagne.dateLimite ? `Clôture : ${longDate(campagne.dateLimite)}` : 'Clôture prochaine'],
      actionLabel: 'Remplir ma fiche',
      actionPath: '/voeux',
    });
  }
  await supabase.from('campagnes_voeux').update({ relance_at: new Date().toISOString() }).eq('id', id);
  await writeAudit({ actor, action: 'VOEUX_RELANCE', entite: 'voeu_campagne', entiteId: id, metadata: { relances: pending.length } });
  return { relances: pending.length };
}

export async function closeDeptCampaign(id: string, actor: AuthUser): Promise<VoeuCampaignDept> {
  const campagne = await getCampaign(id);
  assertManager(campagne, actor);
  if (campagne.statut !== 'ouverte') throw new HttpError(409, 'La campagne est déjà clôturée.');
  const { data, error } = await supabase
    .from('campagnes_voeux')
    .update({ statut: 'closee', closed_at: new Date().toISOString() })
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw new HttpError(500, error.message);
  await writeAudit({ actor, action: 'VOEUX_CAMPAGNE_CLOTUREE', entite: 'voeu_campagne', entiteId: id });
  return mapCampaign(data);
}

interface Unit {
  moduleId: string;
  moduleIntitule: string;
  type: SessionType;
  cible: string;
  cibleLibelle: string;
  heuresHebdo: number;
}

async function buildUnits(departement: string, modules: Module[]): Promise<Unit[]> {
  const { data, error } = await supabase.from('groupes').select('*').eq('departement', departement).order('id');
  if (error) throw new HttpError(500, error.message);
  const groups = (data || []).map((row) => mapGroup(row));
  const units: Unit[] = [];
  for (const mod of modules) {
    const modGroups = groups.filter((g) => g.niveau === mod.niveau && g.specialite === mod.specialite);
    const sections = new Map<string, string>();
    for (const g of modGroups) sections.set(getSectionKey(g), formatSectionLabel(g));
    // Un besoin = une séance hebdomadaire de 1 h 30 (CM par section, TD / TP par groupe) — RG-15.
    const weekly = (_volume: number) => 1.5;
    if (mod.volumes.cm > 0) {
      for (const [key, label] of sections) {
        units.push({ moduleId: mod.id, moduleIntitule: mod.intitule, type: 'CM', cible: key, cibleLibelle: label, heuresHebdo: weekly(mod.volumes.cm) });
      }
    }
    for (const type of ['TD', 'TP'] as SessionType[]) {
      const volume = type === 'TD' ? mod.volumes.td : mod.volumes.tp;
      if (volume <= 0) continue;
      for (const g of modGroups) {
        units.push({ moduleId: mod.id, moduleIntitule: mod.intitule, type, cible: g.id, cibleLibelle: g.libelle, heuresHebdo: weekly(volume) });
      }
    }
  }
  return units;
}

/**
 * V-05 : proposition automatique d'affectation à partir des vœux.
 * Pour chaque unité (CM par section, TD/TP par groupe), on retient le vœu de meilleur rang
 * dont la charge pondérée reste sous la charge de référence ; à défaut, le mieux classé
 * (la surcharge apparaît alors en heures complémentaires). Sans vœu, l'unité reste à couvrir
 * (vacataire ou affectation manuelle).
 */
export async function proposeAffectation(id: string, actor: AuthUser): Promise<AffectationOverview> {
  const campagne = await getCampaign(id);
  assertManager(campagne, actor);
  if (campagne.statut !== 'closee') throw new HttpError(409, 'Clôturez la campagne avant de proposer l’affectation.');
  if (campagne.affectationStatut === 'validee') throw new HttpError(409, 'L’affectation est déjà validée.');

  const [modules, teachers, ponderations, charges, { data: voeuRows, error }] = await Promise.all([
    loadDeptModules(campagne.departement),
    loadDeptTeachers(campagne.departement),
    loadPonderations(campagne.departement),
    loadCharges(campagne.departement),
    supabase.from('voeux').select('*').eq('campagne_id', id),
  ]);
  if (error) throw new HttpError(500, error.message);
  const teacherMap = new Map(teachers.map((t) => [t.id, t]));
  const chargeByGrade = new Map(charges.map((c) => [c.grade, c.volumeHebdo]));
  const reference = (uid: string) => chargeByGrade.get(teacherMap.get(uid)?.grade || '') ?? FALLBACK_CHARGE;
  const units = await buildUnits(campagne.departement, modules);
  const load = new Map<string, number>();

  const rows = units.map((unit) => {
    const candidates = (voeuRows || [])
      .filter((v) => String(v.module_id) === unit.moduleId && v.type_cours === unit.type && teacherMap.has(String(v.enseignant_id)))
      .map((v) => ({ uid: String(v.enseignant_id), rang: Number(v.rang ?? 1) }))
      .sort((a, b) => a.rang - b.rang || (load.get(a.uid) || 0) - (load.get(b.uid) || 0));
    const base = unit.heuresHebdo * ponderations[unit.type];
    const fits = candidates.find((c) => (load.get(c.uid) || 0) + base <= reference(c.uid) + 1e-9);
    const chosen = fits || candidates[0];
    if (chosen) load.set(chosen.uid, (load.get(chosen.uid) || 0) + base);
    return {
      campagne_id: id,
      departement: campagne.departement,
      module_id: unit.moduleId,
      module_intitule: unit.moduleIntitule,
      type: unit.type,
      cible: unit.cible,
      cible_libelle: unit.cibleLibelle,
      heures_hebdo: unit.heuresHebdo,
      enseignant_id: chosen?.uid || null,
      enseignant_nom: chosen ? teacherMap.get(chosen.uid)!.nom : null,
      vacataire: false,
      origine: chosen ? 'voeu' : 'manuel',
      rang_voeu: chosen?.rang ?? null,
      statut: 'proposee',
    };
  });

  const { error: delError } = await supabase.from('affectations').delete().eq('campagne_id', id);
  if (delError) throw new HttpError(500, delError.message);
  if (rows.length) {
    const { error: insError } = await supabase.from('affectations').insert(rows);
    if (insError) throw new HttpError(500, insError.message);
  }
  await supabase.from('campagnes_voeux').update({ affectation_statut: 'proposee' }).eq('id', id);
  await writeAudit({ actor, action: 'AFFECTATION_PROPOSEE', entite: 'voeu_campagne', entiteId: id, metadata: { unites: rows.length } });
  return getAffectationOverview(id, actor);
}

export async function getAffectationOverview(id: string, actor: AuthUser): Promise<AffectationOverview> {
  const campagne = await getCampaign(id);
  await assertCanRead(campagne, actor);
  const [teachers, ponderations, charges, { data, error }] = await Promise.all([
    loadDeptTeachers(campagne.departement),
    loadPonderations(campagne.departement),
    loadCharges(campagne.departement),
    supabase.from('affectations').select('*').eq('campagne_id', id).order('module_intitule').order('type').order('cible_libelle'),
  ]);
  if (error) throw new HttpError(500, error.message);
  let affectations = (data || []).map(mapAffectation);
  if (actor.role === 'A2') affectations = affectations.filter((a) => a.enseignantId === actor.uid);

  const teacherMap = new Map(teachers.map((t) => [t.id, t]));
  const chargeByGrade = new Map(charges.map((c) => [c.grade, c.volumeHebdo]));
  const byKey = new Map<string, ChargeEnseignant>();
  for (const a of affectations) {
    const key = a.enseignantId || (a.vacataire ? `vac:${a.enseignantNom}` : '');
    if (!key) continue;
    const teacher = a.enseignantId ? teacherMap.get(a.enseignantId) : undefined;
    const entry = byKey.get(key) || {
      enseignantId: a.enseignantId || key,
      enseignantNom: a.enseignantNom || teacher?.nom || key,
      grade: a.vacataire ? 'Vacataire' : teacher?.grade || null,
      vacataire: a.vacataire,
      heuresHebdo: 0,
      heuresBase: 0,
      chargeReference: a.vacataire ? 0 : chargeByGrade.get(teacher?.grade || '') ?? FALLBACK_CHARGE,
      heuresComplementaires: 0,
      surcharge: false,
    };
    entry.heuresHebdo = round2(entry.heuresHebdo + a.heuresHebdo);
    entry.heuresBase = round2(entry.heuresBase + a.heuresHebdo * ponderations[a.type]);
    byKey.set(key, entry);
  }
  const chargesList = [...byKey.values()].map((c) => {
    const extra = c.vacataire ? 0 : Math.max(0, round2(c.heuresBase - c.chargeReference));
    return { ...c, heuresComplementaires: extra, surcharge: extra > 0 };
  });
  chargesList.sort((a, b) => Number(b.surcharge) - Number(a.surcharge) || b.heuresBase - a.heuresBase);
  return {
    campagne,
    affectations,
    charges: chargesList,
    nonCouvertes: affectations.filter((a) => !a.enseignantId && !a.vacataire).length,
  };
}

/** V-05 : ajustement manuel — enseignant du département ou vacataire. */
export async function assignAffectation(
  affectationId: string,
  input: { enseignantId?: string | null; vacataireNom?: string | null; motif?: string | null },
  actor: AuthUser,
): Promise<Affectation> {
  const { data: row, error: readError } = await supabase.from('affectations').select('*').eq('id', affectationId).maybeSingle();
  if (readError) throw new HttpError(500, readError.message);
  if (!row) throw new HttpError(404, 'Affectation introuvable.');
  const current = mapAffectation(row);
  const campagne = await getCampaign(current.campagneId);
  assertManager(campagne, actor);
  const afterValidation = campagne.affectationStatut === 'validee';

  let patch: Record<string, unknown>;
  if (input.vacataireNom && input.vacataireNom.trim()) {
    patch = { enseignant_id: null, enseignant_nom: input.vacataireNom.trim(), vacataire: true, origine: 'vacataire', rang_voeu: null };
  } else if (input.enseignantId) {
    const teacher = (await loadDeptTeachers(campagne.departement)).find((t) => t.id === input.enseignantId);
    if (!teacher) throw new HttpError(422, 'Enseignant hors du département.');
    patch = { enseignant_id: teacher.id, enseignant_nom: teacher.nom, vacataire: false, origine: 'manuel', rang_voeu: null };
  } else {
    patch = { enseignant_id: null, enseignant_nom: null, vacataire: false, origine: 'manuel', rang_voeu: null };
  }
  if (afterValidation) patch.statut = 'validee';
  const { data, error } = await supabase.from('affectations').update(patch).eq('id', affectationId).select('*').single();
  if (error) throw new HttpError(500, error.message);
  const updated = mapAffectation(data);
  // V-06 / RG-16 : après validation, toute modification est tracée (avant / après) et notifiée.
  await writeAudit({
    actor,
    action: afterValidation ? 'AFFECTATION_MODIFIEE_APRES_VALIDATION' : 'AFFECTATION_MODIFIEE',
    entite: 'affectation',
    entiteId: affectationId,
    metadata: { avant: { enseignant: current.enseignantNom, vacataire: current.vacataire }, apres: { enseignant: updated.enseignantNom, vacataire: updated.vacataire }, motif: input.motif || null },
  });
  if (afterValidation) {
    const unit = `${updated.moduleIntitule} (${updated.type}, ${updated.cibleLibelle})`;
    if (current.enseignantId && current.enseignantId !== updated.enseignantId) {
      await notifyUser(current.enseignantId, {
        type: 'affectation',
        titre: 'Charge modifiée',
        message: `${unit} ne fait plus partie de votre charge.${input.motif ? ` Motif : ${input.motif}` : ''}`,
        lien: '/voeux',
      });
    }
    if (updated.enseignantId && updated.enseignantId !== current.enseignantId) {
      emailUser(updated.enseignantId, {
        subject: 'Charge modifiée après validation',
        heading: 'Un enseignement vous est affecté',
        message: `Le chef de département vous affecte ${unit}.${input.motif ? ` Motif : ${input.motif}` : ''}`,
        actionPath: '/voeux',
      });
      await notifyUser(updated.enseignantId, {
        type: 'affectation',
        titre: 'Charge modifiée',
        message: `${unit} vous est affecté(e).${input.motif ? ` Motif : ${input.motif}` : ''}`,
        lien: '/voeux',
      });
    }
  }
  return updated;
}

/** RG-17 / V-03 : relance automatique des retardataires deux jours avant la clôture. */
export async function autoRemindCampaigns(): Promise<number> {
  const inTwoDays = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
  const { data, error } = await supabase
    .from('campagnes_voeux')
    .select('*')
    .is('module_id', null)
    .eq('statut', 'ouverte')
    .is('relance_at', null)
    .lte('date_limite', inTwoDays);
  if (error || !data?.length) return 0;
  let total = 0;
  for (const row of data) {
    const campagne = mapCampaign(row);
    const system = { uid: String(row.ouvert_par), role: 'N1' as const, departement: campagne.departement, email: 'systeme' };
    try {
      total += (await remindTeachers(campagne.id, system)).relances;
    } catch {
      // campagne incohérente : ignorée, réessayée au prochain passage
    }
  }
  return total;
}

/** V-06 : validation de l'affectation (toutes les unités doivent être couvertes). */
export async function validateAffectation(id: string, actor: AuthUser): Promise<AffectationOverview> {
  const campagne = await getCampaign(id);
  assertManager(campagne, actor);
  const overview = await getAffectationOverview(id, actor);
  if (!overview.affectations.length) throw new HttpError(409, 'Aucune affectation à valider : lancez la proposition.');
  if (overview.nonCouvertes > 0) {
    throw new HttpError(409, `${overview.nonCouvertes} unité(s) d’enseignement sans enseignant : affectez un enseignant ou un vacataire.`);
  }
  const now = new Date().toISOString();
  const { error } = await supabase
    .from('affectations')
    .update({ statut: 'validee', validated_by: actor.uid, validated_at: now })
    .eq('campagne_id', id);
  if (error) throw new HttpError(500, error.message);
  await supabase.from('campagnes_voeux').update({ affectation_statut: 'validee', validated_at: now }).eq('id', id);

  for (const charge of overview.charges) {
    if (charge.vacataire) continue;
    const units = overview.affectations.filter((a) => a.enseignantId === charge.enseignantId);
    emailUser(charge.enseignantId, {
      subject: `Votre charge définitive — ${campagne.titre}`,
      heading: 'Affectation des enseignements validée',
      message: `Votre charge hebdomadaire est de ${charge.heuresHebdo} h (${charge.heuresBase} h de base, référence ${charge.chargeReference} h)${charge.heuresComplementaires > 0 ? `, dont ${charge.heuresComplementaires} h complémentaires` : ''}.`,
      details: units.map((a) => `${a.moduleIntitule} — ${a.type} — ${a.cibleLibelle} (${a.heuresHebdo} h)`),
      table: {
        columns: ['Module', 'Type', 'Groupe / section', 'Heures / semaine'],
        nowrap: [1, 3],
        rows: units.map((a) => ({ cells: [a.moduleIntitule, a.type, a.cibleLibelle, `${a.heuresHebdo} h`] })),
      },
      actionLabel: 'Voir ma charge',
      actionPath: '/voeux',
    });
    await notifyUser(charge.enseignantId, {
      type: 'affectation',
      titre: 'Affectation des enseignements validée',
      message: `Votre charge : ${charge.heuresHebdo} h/semaine (${charge.heuresBase} h base, référence ${charge.chargeReference} h)${charge.heuresComplementaires > 0 ? `, dont ${charge.heuresComplementaires} h complémentaires` : ''}.`,
      lien: '/voeux',
    });
  }
  const totalExtra = round2(overview.charges.reduce((sum, c) => sum + c.heuresComplementaires, 0));
  const { data: anyGroup } = await supabase.from('groupes').select('faculte').eq('departement', campagne.departement).limit(1);
  const faculte = anyGroup?.[0]?.faculte ? String(anyGroup[0].faculte) : actor.faculte;
  if (faculte) {
    await notifyN2Faculty(faculte, {
      type: 'affectation',
      titre: 'Affectation validée',
      message: `${campagne.departement} a validé son affectation (${overview.affectations.length} unités, ${totalExtra} h complémentaires/semaine, ${overview.charges.filter((c) => c.vacataire).length} vacataire(s)).`,
      lien: '/voeux',
    });
  }
  await writeAudit({ actor, action: 'AFFECTATION_VALIDEE', entite: 'voeu_campagne', entiteId: id, metadata: { heuresComplementaires: totalExtra } });
  return getAffectationOverview(id, actor);
}
