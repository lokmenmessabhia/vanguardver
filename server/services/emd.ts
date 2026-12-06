import type { AuthUser } from '../auth.js';
import type { Emd, EmdConflict, Group, Room, Session, TimeSlot } from '../../shared/types.js';
import { formatSectionLabel, getSectionKey, isStudyDayIso } from '../../shared/timetable.js';
import { mapGroup, mapModule, mapRoom, mapSession, supabase } from '../supabase.js';
import { canManageDepartment } from '../rbac.js';
import { HttpError, overlaps } from '../utils.js';
import { writeAudit } from './audit.js';
import { evaluateEmdConflicts, splitStudentsIntoRooms, type EmargementRoom } from '../emdRules.js';
export { MAX_EMD_PER_DAY, evaluateEmdConflicts, splitStudentsIntoRooms, type EmargementRoom } from '../emdRules.js';
import { notifyUser } from './notifications.js';
import { emailUser, longDate } from './mailer.js';
import { getAttributedRoomCodes, loadCalendarContext } from './settings.js';

export function mapEmd(row: Record<string, unknown>): Emd {
  const arr = (value: unknown) => (Array.isArray(value) ? value.map((v) => String(v)) : []);
  return {
    id: String(row.id),
    moduleId: String(row.module_id),
    moduleIntitule: String(row.module_intitule),
    semestre: String(row.semestre),
    sectionKey: String(row.section_key),
    sectionLabel: String(row.section_label),
    groupeIds: arr(row.groupe_ids),
    jour: String(row.jour),
    creneau: { debut: String(row.heure_debut).slice(0, 5), fin: String(row.heure_fin).slice(0, 5) },
    salles: arr(row.salles),
    surveillants: arr(row.surveillants),
    surveillantsNoms: arr(row.surveillants_noms),
    effectif: Number(row.effectif ?? 0),
    capacite: Number(row.capacite ?? 0),
    statut: row.statut as Emd['statut'],
    departement: String(row.departement),
    faculte: String(row.faculte),
    createdAt: String(row.created_at),
    publishedAt: row.published_at ? String(row.published_at) : null,
  };
}

export interface EmdInput {
  moduleId: string;
  sectionKey: string;
  jour: string;
  creneau: TimeSlot;
  salles: string[];
  surveillants: string[];
  semestre: string;
  /** E-11 : désignation automatique des surveillants disponibles. */
  autoSurveillants?: boolean;
}

/** Nombre minimal de surveillants : 1 par salle, 2 dès 60 places. */
function requiredSurveillants(rooms: Room[]): number {
  return rooms.reduce((sum, room) => sum + (room.capacite >= 60 ? 2 : 1), 0);
}

async function loadDayContext(jour: string, semestre: string) {
  const [{ data: sessionRows, error: sErr }, { data: emdRows, error: eErr }] = await Promise.all([
    supabase
      .from('seances')
      .select('*')
      .eq('semestre', semestre)
      .eq('jour', jour)
      .in('statut', ['brouillon', 'publiee', 'rattrapage']),
    supabase.from('emds').select('*').eq('jour', jour).neq('statut', 'annulee'),
  ]);
  if (sErr) throw new HttpError(500, sErr.message);
  if (eErr) throw new HttpError(500, eErr.message);
  return {
    sessions: (sessionRows || []).map(mapSession),
    emds: (emdRows || []).map(mapEmd),
  };
}

async function loadSectionGroups(sectionKey: string): Promise<Group[]> {
  const [departement, specialite, niveau, section] = sectionKey.split('::');
  const { data, error } = await supabase
    .from('groupes')
    .select('*, groupe_etudiants(etudiant_id, etudiant_nom, ordre)')
    .eq('departement', departement)
    .eq('specialite', specialite)
    .eq('niveau', niveau)
    .eq('section', section);
  if (error) throw new HttpError(500, error.message);
  return (data || []).map((row) =>
    mapGroup(row, Array.isArray(row.groupe_etudiants) ? (row.groupe_etudiants as Record<string, unknown>[]) : []),
  );
}

async function loadDeptTeachers(departement: string): Promise<Map<string, string>> {
  const { data, error } = await supabase
    .from('users')
    .select('id, nom')
    .eq('profil', 'A2')
    .eq('departement', departement);
  if (error) throw new HttpError(500, error.message);
  return new Map((data || []).map((row) => [String(row.id), String(row.nom)]));
}

async function pickSurveillants(params: {
  departement: string;
  count: number;
  jour: string;
  creneau: TimeSlot;
  sessions: Session[];
  emds: Emd[];
  teachers: Map<string, string>;
}): Promise<string[]> {
  const { count, creneau, sessions, emds, teachers } = params;
  const busy = new Set<string>();
  for (const s of sessions) if (overlaps(s.creneau, creneau)) busy.add(s.enseignantId);
  for (const e of emds) if (overlaps(e.creneau, creneau)) e.surveillants.forEach((u) => busy.add(u));

  // Répartition équitable : on privilégie ceux qui ont le moins de surveillances ce semestre.
  const { data } = await supabase.from('emds').select('surveillants').neq('statut', 'annulee').eq('departement', params.departement);
  const load = new Map<string, number>();
  for (const row of data || []) {
    for (const uid of (row.surveillants as string[]) || []) load.set(uid, (load.get(uid) || 0) + 1);
  }
  return [...teachers.keys()]
    .filter((uid) => !busy.has(uid))
    .sort((a, b) => (load.get(a) || 0) - (load.get(b) || 0) || (teachers.get(a) || '').localeCompare(teachers.get(b) || ''))
    .slice(0, count);
}

export async function listEmds(actor: AuthUser, semestre?: string): Promise<Emd[]> {
  let query = supabase.from('emds').select('*').order('jour').order('heure_debut');
  if (semestre) query = query.eq('semestre', semestre);
  if (actor.role === 'N1') query = query.eq('departement', actor.departement || '');
  else {
    query = query.eq('statut', 'publiee');
    if (actor.role === 'N2') query = query.eq('faculte', actor.faculte || '');
    else if (actor.role === 'A2') query = query.contains('surveillants', [actor.uid]);
    else if (actor.role === 'A1') {
      const groups = actor.groupeIds || [];
      if (!groups.length) return [];
      query = query.overlaps('groupe_ids', groups);
    }
  }
  const { data, error } = await query;
  if (error) throw new HttpError(500, error.message);
  return (data || []).map(mapEmd);
}

export async function createEmd(input: EmdInput, actor: AuthUser): Promise<Emd> {
  const departement = actor.departement || '';
  if (!canManageDepartment(actor, departement)) {
    throw new HttpError(403, 'Seul le chef de département programme les EMD.');
  }
  if (!isStudyDayIso(input.jour)) {
    throw new HttpError(422, 'Un EMD ne peut être programmé que du dimanche au jeudi.');
  }
  if (input.creneau.debut >= input.creneau.fin) throw new HttpError(422, 'Le créneau est invalide.');
  if (!input.salles.length) throw new HttpError(422, 'Au moins une salle est obligatoire.');

  const { data: modRow, error: modErr } = await supabase.from('modules').select('*').eq('id', input.moduleId).maybeSingle();
  if (modErr) throw new HttpError(500, modErr.message);
  if (!modRow) throw new HttpError(404, 'Module introuvable.');
  const mod = mapModule(modRow);
  if (mod.departement !== departement) throw new HttpError(403, 'Module hors de votre département.');

  const groups = await loadSectionGroups(input.sectionKey);
  if (!groups.length) throw new HttpError(404, 'Section introuvable.');
  if (groups[0].departement !== departement) throw new HttpError(403, 'Section hors de votre département.');
  if (groups[0].niveau !== mod.niveau || groups[0].specialite !== mod.specialite) {
    throw new HttpError(422, 'Ce module n’est pas enseigné à cette section.');
  }
  const effectif = new Set(groups.flatMap((g) => g.etudiants.map((s) => s.id))).size;

  const salles = [...new Set(input.salles)];
  const { data: roomRows, error: roomErr } = await supabase.from('salles').select('*').in('code', salles);
  if (roomErr) throw new HttpError(500, roomErr.message);
  const rooms = (roomRows || []).map(mapRoom);
  if (rooms.length !== salles.length) throw new HttpError(422, 'Salle inconnue.');
  const maintenance = rooms.find((r) => r.statut === 'maintenance');
  if (maintenance) throw new HttpError(409, `Salle ${maintenance.code} en maintenance (R13).`);
  const attributed = await getAttributedRoomCodes(departement);
  const notAttributed = attributed ? salles.filter((code) => !attributed.has(code)) : [];
  if (notAttributed.length) {
    throw new HttpError(409, `Salle(s) non attribuée(s) au département : ${notAttributed.join(', ')}.`);
  }
  const capacite = rooms.reduce((sum, r) => sum + r.capacite, 0);

  const [teachers, day, calendar] = await Promise.all([
    loadDeptTeachers(departement),
    loadDayContext(input.jour, input.semestre),
    loadCalendarContext(),
  ]);

  let surveillants = [...new Set(input.surveillants)];
  const needed = requiredSurveillants(rooms);
  if (input.autoSurveillants && surveillants.length < needed) {
    const extra = await pickSurveillants({
      departement,
      count: needed - surveillants.length,
      jour: input.jour,
      creneau: input.creneau,
      sessions: day.sessions,
      emds: day.emds,
      teachers: new Map([...teachers].filter(([uid]) => !surveillants.includes(uid))),
    });
    surveillants = [...surveillants, ...extra];
  }
  const unknown = surveillants.filter((uid) => !teachers.has(uid));
  if (unknown.length) throw new HttpError(422, 'Les surveillants doivent être des enseignants du département.');
  if (surveillants.length < needed) {
    throw new HttpError(422, `Il faut au moins ${needed} surveillant(s) pour ${rooms.length} salle(s) (${surveillants.length} disponible(s)).`);
  }

  const groupeIds = groups.map((g) => g.id);
  const conflicts = evaluateEmdConflicts({
    candidate: { jour: input.jour, creneau: input.creneau, salles, surveillants, groupeIds },
    sessions: day.sessions,
    emds: day.emds,
    names: teachers,
    effectif,
    capacite,
    blockedReason: calendar.blockedReason(input.jour),
  });
  if (conflicts.length) {
    await writeAudit({
      actor,
      action: 'EMD_REFUSE_CONFLIT',
      entite: 'emd',
      entiteId: `${input.moduleId}:${input.jour}`,
      metadata: { conflicts },
    });
    throw new HttpError(409, 'EMD refusé : conflit détecté.', { conflicts });
  }

  const { data, error } = await supabase
    .from('emds')
    .insert({
      module_id: mod.id,
      module_intitule: mod.intitule,
      semestre: input.semestre,
      section_key: getSectionKey(groups[0]),
      section_label: formatSectionLabel(groups[0]),
      groupe_ids: groupeIds,
      jour: input.jour,
      heure_debut: input.creneau.debut,
      heure_fin: input.creneau.fin,
      salles,
      surveillants,
      surveillants_noms: surveillants.map((uid) => teachers.get(uid) || uid),
      effectif,
      capacite,
      statut: 'brouillon',
      departement,
      faculte: mod.faculte,
      created_by: actor.uid,
    })
    .select('*')
    .single();
  if (error) throw new HttpError(500, error.message);
  const emd = mapEmd(data);
  await writeAudit({
    actor,
    action: 'EMD_CREE',
    entite: 'emd',
    entiteId: emd.id,
    metadata: { moduleId: mod.id, jour: emd.jour, creneau: emd.creneau, salles, surveillants, auto: Boolean(input.autoSurveillants) },
  });
  return emd;
}

async function getEmd(id: string): Promise<Emd> {
  const { data, error } = await supabase.from('emds').select('*').eq('id', id).maybeSingle();
  if (error) throw new HttpError(500, error.message);
  if (!data) throw new HttpError(404, 'EMD introuvable.');
  return mapEmd(data);
}

export async function deleteEmd(id: string, actor: AuthUser): Promise<void> {
  const emd = await getEmd(id);
  if (!canManageDepartment(actor, emd.departement)) throw new HttpError(403, 'Action réservée au chef de département.');
  if (emd.statut !== 'brouillon') throw new HttpError(409, 'Un EMD publié s’annule, il ne se supprime pas.');
  const { error } = await supabase.from('emds').delete().eq('id', id);
  if (error) throw new HttpError(500, error.message);
  await writeAudit({ actor, action: 'EMD_SUPPRIME', entite: 'emd', entiteId: id });
}

async function notifyEmdAudience(emd: Emd, titre: string, message: string): Promise<number> {
  const { data } = await supabase.from('groupe_etudiants').select('etudiant_id').in('groupe_id', emd.groupeIds);
  const recipients = new Set<string>([...(data || []).map((r) => String(r.etudiant_id)), ...emd.surveillants]);
  await Promise.all([...recipients].map((uid) => notifyUser(uid, { type: 'emd', titre, message, lien: '/emd' })));
  return recipients.size;
}

export async function cancelEmd(id: string, motif: string, actor: AuthUser): Promise<Emd> {
  const emd = await getEmd(id);
  if (!canManageDepartment(actor, emd.departement)) throw new HttpError(403, 'Action réservée au chef de département.');
  if (emd.statut !== 'publiee') throw new HttpError(409, 'Seul un EMD publié peut être annulé.');
  const { data, error } = await supabase.from('emds').update({ statut: 'annulee' }).eq('id', id).select('*').single();
  if (error) throw new HttpError(500, error.message);
  const updated = mapEmd(data);
  for (const uid of emd.surveillants) {
    emailUser(uid, {
      subject: `Surveillance annulée : ${emd.moduleIntitule} (${emd.jour})`,
      heading: 'Une surveillance d’EMD est annulée',
      message: `L’épreuve que vous deviez surveiller est annulée.${motif ? ` Motif : ${motif}` : ''}`,
      details: [`${longDate(emd.jour)}, ${emd.creneau.debut}–${emd.creneau.fin} — ${emd.moduleIntitule} (${emd.sectionLabel}) — salle(s) ${emd.salles.join(', ')}`],
      table: {
        columns: ['Date', 'Horaire', 'Épreuve', 'Section', 'Salle(s)', 'Statut'],
        nowrap: [1],
        rows: [
          {
            cells: [longDate(emd.jour), `${emd.creneau.debut}–${emd.creneau.fin}`, emd.moduleIntitule, emd.sectionLabel, emd.salles.join(', '), 'ANNULÉE'],
            tone: 'cancelled',
          },
        ],
      },
      actionPath: '/emd',
    });
  }
  await notifyEmdAudience(updated, 'EMD annulé', `L’EMD « ${emd.moduleIntitule} » du ${emd.jour} (${emd.creneau.debut}) est annulé.${motif ? ` Motif : ${motif}` : ''}`);
  await writeAudit({ actor, action: 'EMD_ANNULE', entite: 'emd', entiteId: id, metadata: { motif } });
  return updated;
}

export async function publishEmds(semestre: string, actor: AuthUser): Promise<{ published: number; notified: number }> {
  const departement = actor.departement || '';
  if (!canManageDepartment(actor, departement)) throw new HttpError(403, 'Seul le chef de département publie le planning des EMD.');
  const { data, error } = await supabase
    .from('emds')
    .select('*')
    .eq('departement', departement)
    .eq('semestre', semestre)
    .eq('statut', 'brouillon');
  if (error) throw new HttpError(500, error.message);
  const drafts = (data || []).map(mapEmd);
  if (!drafts.length) throw new HttpError(400, 'Aucun EMD en brouillon à publier.');

  // Re-vérification : l'EDT a pu changer depuis la saisie.
  const calendar = await loadCalendarContext();
  const teachers = await loadDeptTeachers(departement);
  for (const emd of drafts) {
    const day = await loadDayContext(emd.jour, emd.semestre);
    const conflicts = evaluateEmdConflicts({
      candidate: { id: emd.id, jour: emd.jour, creneau: emd.creneau, salles: emd.salles, surveillants: emd.surveillants, groupeIds: emd.groupeIds },
      sessions: day.sessions,
      emds: day.emds,
      names: teachers,
      effectif: emd.effectif,
      capacite: emd.capacite,
      blockedReason: calendar.blockedReason(emd.jour),
    });
    if (conflicts.length) {
      throw new HttpError(409, `Publication bloquée : l’EMD « ${emd.moduleIntitule} » du ${emd.jour} est en conflit.`, { conflicts });
    }
  }

  const now = new Date().toISOString();
  const { error: updError } = await supabase
    .from('emds')
    .update({ statut: 'publiee', published_at: now })
    .in('id', drafts.map((e) => e.id));
  if (updError) throw new HttpError(500, updError.message);

  // La convocation par e-mail des surveillants est proposée juste après la publication
  // (fenêtre « Envoyer un e-mail aux enseignants ? », POST /relances/emd).

  let notified = 0;
  for (const emd of drafts) {
    notified += await notifyEmdAudience(
      emd,
      'Planning des EMD publié',
      `EMD « ${emd.moduleIntitule} » le ${emd.jour} de ${emd.creneau.debut} à ${emd.creneau.fin} — salle(s) ${emd.salles.join(', ')}.`,
    );
  }
  await writeAudit({
    actor,
    action: 'EMD_PUBLIES',
    entite: 'semestre',
    entiteId: `${departement}_${semestre}`,
    metadata: { published: drafts.length, notified },
  });
  return { published: drafts.length, notified };
}

export async function getEmdEmargement(id: string, actor: AuthUser): Promise<{ emd: Emd; salles: EmargementRoom[] }> {
  const emd = await getEmd(id);
  const allowed =
    (actor.role === 'N1' && actor.departement === emd.departement) ||
    (actor.role === 'N2' && actor.faculte === emd.faculte) ||
    actor.role === 'N3' ||
    (actor.role === 'A2' && emd.surveillants.includes(actor.uid));
  if (!allowed) throw new HttpError(403, 'Listes d’émargement réservées au département, à la faculté et aux surveillants de l’épreuve.');
  const { data: groupRows, error } = await supabase
    .from('groupes')
    .select('*, groupe_etudiants(etudiant_id, etudiant_nom, ordre)')
    .in('id', emd.groupeIds);
  if (error) throw new HttpError(500, error.message);
  const seen = new Set<string>();
  const students: { id: string; nom: string; groupe: string }[] = [];
  for (const row of groupRows || []) {
    const group = mapGroup(row, Array.isArray(row.groupe_etudiants) ? (row.groupe_etudiants as Record<string, unknown>[]) : []);
    for (const st of group.etudiants) {
      if (seen.has(st.id)) continue;
      seen.add(st.id);
      students.push({ id: st.id, nom: st.nom, groupe: group.libelle || group.id });
    }
  }
  const { data: roomRows, error: roomErr } = await supabase.from('salles').select('*').in('code', emd.salles);
  if (roomErr) throw new HttpError(500, roomErr.message);
  const capacities = new Map((roomRows || []).map(mapRoom).map((r) => [r.code, r.capacite]));
  const rooms = emd.salles.map((code) => ({ code, capacite: capacities.get(code) || 0 }));
  return { emd, salles: splitStudentsIntoRooms(students, rooms) };
}
