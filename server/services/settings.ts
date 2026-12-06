import type { AuthUser } from '../auth.js';
import type {
  CalendrierPeriode,
  CalendrierPeriodeType,
  ChargeReference,
  DepartmentSettings,
  GrilleHoraire,
  GrilleType,
  Module,
  Ponderation,
  SalleAttribution,
  SessionType,
  TimeSlot,
} from '../../shared/types.js';
import { mapModule, supabase } from '../supabase.js';
import { canManageDepartment } from '../rbac.js';
import { HttpError, toMinutes } from '../utils.js';
import { writeAudit } from './audit.js';
import { notifyN1Department } from './notifications.js';

/** Valeurs par défaut, modifiables par le chef de département. */
/** RG-15 : volume = (Nb CM + Nb TD × pondération TD + Nb TP × pondération TP) × 1,5 h — le CM compte 1. */
export const DEFAULT_PONDERATIONS: Record<SessionType, number> = { CM: 1, TD: 1, TP: 1 };

/** RG-02 : grille normale par défaut (6 créneaux de 1 h 30, pause 12:50–13:00). Pas de grille Ramadan par défaut. */
export const DEFAULT_GRILLE_NORMALE: TimeSlot[] = [
  { debut: '08:00', fin: '09:30' },
  { debut: '09:40', fin: '11:10' },
  { debut: '11:20', fin: '12:50' },
  { debut: '13:00', fin: '14:30' },
  { debut: '14:40', fin: '16:10' },
  { debut: '16:20', fin: '17:50' },
];
export const DEFAULT_GRADES = ['Professeur', 'MCA', 'MCB', 'MAA', 'MAB'];

/**
 * Une table absente (migration non appliquée) ne doit pas casser l'EDT existant :
 * on retombe alors sur « aucun paramétrage ».
 */
function isMissingRelation(error: { message?: string; code?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    /does not exist|Could not find the table/i.test(error.message || '')
  );
}

function toSlot(value: unknown): TimeSlot | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const debut = String(raw.debut ?? '').slice(0, 5);
  const fin = String(raw.fin ?? '').slice(0, 5);
  if (!/^\d{2}:\d{2}$/.test(debut) || !/^\d{2}:\d{2}$/.test(fin)) return null;
  return { debut, fin };
}

function mapGrille(row: Record<string, unknown>): GrilleHoraire {
  const creneaux = Array.isArray(row.creneaux)
    ? (row.creneaux as unknown[]).map(toSlot).filter((slot): slot is TimeSlot => Boolean(slot))
    : [];
  return {
    departement: String(row.departement),
    type: row.type as GrilleType,
    creneaux: creneaux.sort((a, b) => toMinutes(a.debut) - toMinutes(b.debut)),
    pause: toSlot(row.pause),
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

function mapPeriode(row: Record<string, unknown>): CalendrierPeriode {
  return {
    id: String(row.id),
    annee: String(row.annee),
    type: row.type as CalendrierPeriodeType,
    libelle: String(row.libelle),
    dateDebut: String(row.date_debut),
    dateFin: String(row.date_fin),
    semestre: row.semestre ? String(row.semestre) : null,
  };
}

function mapAttribution(row: Record<string, unknown>): SalleAttribution {
  return {
    salleCode: String(row.salle_code),
    departement: String(row.departement),
    faculte: String(row.faculte),
    attribuePar: row.attribue_par ? String(row.attribue_par) : null,
    attribueAt: String(row.attribue_at),
  };
}

// ---------------------------------------------------------------------------
// Grilles horaires (RG-02)
// ---------------------------------------------------------------------------

export async function loadGrilles(
  departement: string,
): Promise<{ normale: GrilleHoraire | null; ramadan: GrilleHoraire | null }> {
  const { data, error } = await supabase
    .from('grilles_horaires')
    .select('*')
    .eq('departement', departement);
  if (error) {
    if (isMissingRelation(error)) return { normale: null, ramadan: null }; // migration absente : saisie libre
    throw new HttpError(500, error.message);
  }
  const grilles = (data || []).map(mapGrille);
  return {
    normale: grilles.find((g) => g.type === 'normale' && g.creneaux.length) || {
      departement,
      type: 'normale',
      creneaux: DEFAULT_GRILLE_NORMALE,
      pause: { debut: '12:50', fin: '13:00' },
    },
    ramadan: grilles.find((g) => g.type === 'ramadan' && g.creneaux.length) || null,
  };
}

function validateGrille(creneaux: TimeSlot[], pause: TimeSlot | null): void {
  const sorted = [...creneaux].sort((a, b) => toMinutes(a.debut) - toMinutes(b.debut));
  for (let i = 0; i < sorted.length; i += 1) {
    const slot = sorted[i];
    if (toMinutes(slot.debut) >= toMinutes(slot.fin)) {
      throw new HttpError(422, `Créneau invalide : ${slot.debut}–${slot.fin}.`);
    }
    if (i > 0 && toMinutes(sorted[i - 1].fin) > toMinutes(slot.debut)) {
      throw new HttpError(422, `Les créneaux ${sorted[i - 1].debut}–${sorted[i - 1].fin} et ${slot.debut}–${slot.fin} se chevauchent.`);
    }
    if (
      pause &&
      toMinutes(slot.debut) < toMinutes(pause.fin) &&
      toMinutes(pause.debut) < toMinutes(slot.fin)
    ) {
      throw new HttpError(422, `Le créneau ${slot.debut}–${slot.fin} empiète sur la pause ${pause.debut}–${pause.fin}.`);
    }
  }
  if (pause && toMinutes(pause.debut) >= toMinutes(pause.fin)) {
    throw new HttpError(422, 'La pause est invalide.');
  }
}

export async function saveGrille(
  input: { type: GrilleType; creneaux: TimeSlot[]; pause: TimeSlot | null },
  actor: AuthUser,
): Promise<GrilleHoraire> {
  const departement = actor.departement || '';
  if (!canManageDepartment(actor, departement)) {
    throw new HttpError(403, 'Seul le chef de département paramètre la grille horaire.');
  }
  validateGrille(input.creneaux, input.pause);
  if (input.type === 'ramadan') {
    const { normale } = await loadGrilles(departement);
    if (normale && normale.creneaux.length !== input.creneaux.length) {
      throw new HttpError(
        422,
        `La grille Ramadan doit avoir autant de créneaux que la grille normale (${normale.creneaux.length}) : chaque séance est décalée sur le créneau de même rang.`,
      );
    }
  }
  const row = {
    departement,
    type: input.type,
    creneaux: [...input.creneaux].sort((a, b) => toMinutes(a.debut) - toMinutes(b.debut)),
    pause: input.pause,
    updated_by: actor.uid,
    updated_at: new Date().toISOString(),
  };
  const { data, error } = await supabase
    .from('grilles_horaires')
    .upsert(row, { onConflict: 'departement,type' })
    .select('*')
    .single();
  if (error) throw new HttpError(500, error.message);
  await writeAudit({
    actor,
    action: 'GRILLE_HORAIRE_MODIFIEE',
    entite: 'grille_horaire',
    entiteId: `${departement}:${input.type}`,
    metadata: { creneaux: row.creneaux, pause: row.pause },
  });
  return mapGrille(data);
}

// ---------------------------------------------------------------------------
// Pondérations (RG-15) et charge de référence (RG-18)
// ---------------------------------------------------------------------------

export async function loadPonderations(departement: string): Promise<Record<SessionType, number>> {
  const result = { ...DEFAULT_PONDERATIONS };
  const { data, error } = await supabase
    .from('ponderations')
    .select('*')
    .eq('departement', departement);
  if (error) {
    if (isMissingRelation(error)) return result;
    throw new HttpError(500, error.message);
  }
  for (const row of data || []) {
    result[row.type as SessionType] = Number(row.coefficient);
  }
  result.CM = 1; // RG-15 : le CM n'est pas pondéré
  return result;
}

export async function loadCharges(departement: string): Promise<ChargeReference[]> {
  const { data, error } = await supabase
    .from('charges_reference')
    .select('*')
    .eq('departement', departement)
    .order('grade');
  if (error) {
    if (isMissingRelation(error)) return [];
    throw new HttpError(500, error.message);
  }
  return (data || []).map((row) => ({
    departement: String(row.departement),
    grade: String(row.grade),
    volumeHebdo: Number(row.volume_hebdo),
  }));
}

export async function getDepartmentSettings(
  departement: string,
): Promise<DepartmentSettings> {
  const [grilles, ponderations, charges] = await Promise.all([
    loadGrilles(departement),
    loadPonderations(departement),
    loadCharges(departement),
  ]);
  const ponderationList: Ponderation[] = (['CM', 'TD', 'TP'] as SessionType[]).map((type) => ({
    departement,
    type,
    coefficient: ponderations[type],
  }));
  return { departement, grilles, ponderations: ponderationList, charges };
}

export async function savePonderations(
  input: { CM: number; TD: number; TP: number },
  actor: AuthUser,
): Promise<Ponderation[]> {
  const departement = actor.departement || '';
  if (!canManageDepartment(actor, departement)) {
    throw new HttpError(403, 'Seul le chef de département paramètre les pondérations.');
  }
  const now = new Date().toISOString();
  const rows = (['CM', 'TD', 'TP'] as SessionType[]).map((type) => ({
    departement,
    type,
    coefficient: type === 'CM' ? 1 : input[type],
    updated_at: now,
  }));
  const { error } = await supabase.from('ponderations').upsert(rows, { onConflict: 'departement,type' });
  if (error) throw new HttpError(500, error.message);
  await writeAudit({
    actor,
    action: 'PONDERATIONS_MODIFIEES',
    entite: 'ponderation',
    entiteId: departement,
    metadata: input,
  });
  return rows.map((row) => ({ departement, type: row.type, coefficient: row.coefficient }));
}

export async function saveCharges(
  input: { grade: string; volumeHebdo: number }[],
  actor: AuthUser,
): Promise<ChargeReference[]> {
  const departement = actor.departement || '';
  if (!canManageDepartment(actor, departement)) {
    throw new HttpError(403, 'Seul le chef de département paramètre la charge de référence.');
  }
  const now = new Date().toISOString();
  const grades = new Set(input.map((item) => item.grade.trim()).filter(Boolean));
  if (grades.size !== input.length) {
    throw new HttpError(422, 'Chaque grade doit être unique et renseigné.');
  }
  const { error: delError } = await supabase
    .from('charges_reference')
    .delete()
    .eq('departement', departement);
  if (delError) throw new HttpError(500, delError.message);
  if (input.length) {
    const { error } = await supabase.from('charges_reference').insert(
      input.map((item) => ({
        departement,
        grade: item.grade.trim(),
        volume_hebdo: item.volumeHebdo,
        updated_at: now,
      })),
    );
    if (error) throw new HttpError(500, error.message);
  }
  await writeAudit({
    actor,
    action: 'CHARGES_REFERENCE_MODIFIEES',
    entite: 'charge_reference',
    entiteId: departement,
    metadata: { charges: input },
  });
  return loadCharges(departement);
}

// ---------------------------------------------------------------------------
// Paramètres d'assiduité par module (RG-11 / RG-12)
// ---------------------------------------------------------------------------

export async function updateModuleAttendanceSettings(
  moduleId: string,
  input: { absencesComptees?: boolean; compterAbsencesCm?: boolean; seuilAbsences?: number },
  actor: AuthUser,
): Promise<Module> {
  const { data: current, error: readError } = await supabase
    .from('modules')
    .select('*')
    .eq('id', moduleId)
    .maybeSingle();
  if (readError) throw new HttpError(500, readError.message);
  if (!current) throw new HttpError(404, 'Module introuvable.');
  const mod = mapModule(current);
  if (!canManageDepartment(actor, mod.departement)) {
    throw new HttpError(403, 'Seul le chef de département paramètre les modules de son département.');
  }
  const patch: Record<string, unknown> = {};
  if (input.absencesComptees !== undefined) patch.absences_comptees = input.absencesComptees;
  if (input.compterAbsencesCm !== undefined) patch.compter_absences_cm = input.compterAbsencesCm;
  if (input.seuilAbsences !== undefined) patch.seuil_absences = input.seuilAbsences;
  if (!Object.keys(patch).length) return mod;

  const { data, error } = await supabase
    .from('modules')
    .update(patch)
    .eq('id', moduleId)
    .select('*')
    .single();
  if (error) throw new HttpError(500, error.message);
  await writeAudit({
    actor,
    action: 'MODULE_ASSIDUITE_MODIFIEE',
    entite: 'module',
    entiteId: moduleId,
    metadata: {
      avant: {
        absencesComptees: mod.absencesComptees,
        compterAbsencesCm: mod.compterAbsencesCm,
        seuilAbsences: mod.seuilAbsences,
      },
      apres: input,
    },
  });
  return mapModule(data);
}

// ---------------------------------------------------------------------------
// Attribution des salles par le doyen (N2 → N1)
// ---------------------------------------------------------------------------

export async function listSalleAttributions(faculte?: string): Promise<SalleAttribution[]> {
  let query = supabase.from('salles_attributions').select('*');
  if (faculte) query = query.eq('faculte', faculte);
  const { data, error } = await query;
  if (error) {
    if (isMissingRelation(error)) return [];
    throw new HttpError(500, error.message);
  }
  return (data || []).map(mapAttribution);
}

/** Salles attribuées au département, ou null si le doyen n'a encore rien attribué (aucune restriction). */
export async function getAttributedRoomCodes(departement: string): Promise<Set<string> | null> {
  const { data, error } = await supabase
    .from('salles_attributions')
    .select('salle_code')
    .eq('departement', departement);
  if (error) {
    if (isMissingRelation(error)) return null;
    throw new HttpError(500, error.message);
  }
  if (!data?.length) return null;
  return new Set(data.map((row) => String(row.salle_code)));
}

export async function assertRoomAttributed(departement: string, salleCode: string): Promise<void> {
  const allowed = await getAttributedRoomCodes(departement);
  if (allowed && !allowed.has(salleCode)) {
    throw new HttpError(
      409,
      `La salle ${salleCode} n'est pas attribuée à votre département par le doyen.`,
      { conflicts: [{ type: 'salle', message: `Salle ${salleCode} non attribuée au département.`, seanceId: '' }] },
    );
  }
}

export async function setDepartmentRooms(
  departement: string,
  salleCodes: string[],
  actor: AuthUser,
): Promise<SalleAttribution[]> {
  if (actor.role !== 'N2' || !actor.faculte) {
    throw new HttpError(403, 'Seul le doyen attribue les salles aux départements.');
  }
  const { data: deptRows, error: deptError } = await supabase
    .from('groupes')
    .select('departement, faculte')
    .eq('departement', departement)
    .limit(1);
  if (deptError) throw new HttpError(500, deptError.message);
  const deptFaculte = deptRows?.[0]?.faculte ? String(deptRows[0].faculte) : null;
  if (!deptFaculte) throw new HttpError(404, 'Département introuvable.');
  if (deptFaculte !== actor.faculte) throw new HttpError(403, 'Département hors de votre faculté.');

  const unique = [...new Set(salleCodes)];
  if (unique.length) {
    const { data: rooms, error: roomError } = await supabase
      .from('salles')
      .select('code')
      .in('code', unique);
    if (roomError) throw new HttpError(500, roomError.message);
    const known = new Set((rooms || []).map((r) => String(r.code)));
    const unknown = unique.filter((code) => !known.has(code));
    if (unknown.length) throw new HttpError(422, `Salles inconnues : ${unknown.join(', ')}.`);
  }

  const { error: delError } = await supabase
    .from('salles_attributions')
    .delete()
    .eq('departement', departement);
  if (delError) throw new HttpError(500, delError.message);
  if (unique.length) {
    const now = new Date().toISOString();
    const { error } = await supabase.from('salles_attributions').insert(
      unique.map((code) => ({
        salle_code: code,
        departement,
        faculte: deptFaculte,
        attribue_par: actor.uid,
        attribue_at: now,
      })),
    );
    if (error) throw new HttpError(500, error.message);
  }

  await writeAudit({
    actor,
    action: 'SALLES_ATTRIBUEES',
    entite: 'departement',
    entiteId: departement,
    metadata: { salles: unique },
  });
  await notifyN1Department(
    departement,
    {
      type: 'salle',
      titre: 'Salles attribuées par le doyen',
      message: unique.length
        ? `${unique.length} salle(s) attribuée(s) à votre département : ${unique.join(', ')}.`
        : 'Le doyen a retiré toutes les salles attribuées à votre département.',
      lien: '/parametres',
    },
  );
  return listSalleAttributions(actor.faculte);
}

export async function listFacultyDepartments(faculte?: string): Promise<string[]> {
  let query = supabase.from('groupes').select('departement');
  if (faculte) query = query.eq('faculte', faculte);
  const { data, error } = await query;
  if (error) throw new HttpError(500, error.message);
  return [...new Set((data || []).map((row) => String(row.departement)))].sort();
}

// ---------------------------------------------------------------------------
// Calendrier universitaire (RG-19 / RG-20)
// ---------------------------------------------------------------------------

export async function listCalendrier(): Promise<CalendrierPeriode[]> {
  const { data, error } = await supabase
    .from('calendrier_periodes')
    .select('*')
    .order('date_debut');
  if (error) {
    if (isMissingRelation(error)) return [];
    throw new HttpError(500, error.message);
  }
  return (data || []).map(mapPeriode);
}

export async function createCalendrierPeriode(
  input: Omit<CalendrierPeriode, 'id'>,
  actor: AuthUser,
): Promise<CalendrierPeriode> {
  if (actor.role !== 'N3') {
    throw new HttpError(403, 'Seul le rectorat gère le calendrier universitaire.');
  }
  if (input.dateDebut > input.dateFin) throw new HttpError(422, 'La période est invalide.');
  const { data, error } = await supabase
    .from('calendrier_periodes')
    .insert({
      annee: input.annee,
      type: input.type,
      libelle: input.libelle,
      date_debut: input.dateDebut,
      date_fin: input.dateFin,
      semestre: input.semestre || null,
      created_by: actor.uid,
    })
    .select('*')
    .single();
  if (error) throw new HttpError(500, error.message);
  await writeAudit({
    actor,
    action: 'CALENDRIER_PERIODE_AJOUTEE',
    entite: 'calendrier',
    entiteId: String(data.id),
    metadata: { ...input },
  });
  return mapPeriode(data);
}

export async function deleteCalendrierPeriode(id: string, actor: AuthUser): Promise<void> {
  if (actor.role !== 'N3') {
    throw new HttpError(403, 'Seul le rectorat gère le calendrier universitaire.');
  }
  const { error } = await supabase.from('calendrier_periodes').delete().eq('id', id);
  if (error) throw new HttpError(500, error.message);
  await writeAudit({
    actor,
    action: 'CALENDRIER_PERIODE_SUPPRIMEE',
    entite: 'calendrier',
    entiteId: id,
  });
}

export { buildCalendarContext, resolveSlotForDate, type CalendarContext } from '../scheduling.js';
import { buildCalendarContext, type CalendarContext } from '../scheduling.js';

export async function loadCalendarContext(): Promise<CalendarContext> {
  return buildCalendarContext(await listCalendrier());
}

