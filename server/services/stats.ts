import type { AuthUser } from '../auth.js';
import type { Emd, Session, SessionType } from '../../shared/types.js';
import { fetchAllRows, mapGroup, mapModule, mapSession, supabase } from '../supabase.js';
import { HttpError, sessionEnd, toMinutes } from '../utils.js';
import { getAttributedRoomCodes, listFacultyDepartments, loadCharges, loadGrilles, loadPonderations } from './settings.js';
import { getAffectationOverview, getCampaignDetail } from './voeuxDept.js';
import { mapRoom } from '../supabase.js';

/** Charge de référence appliquée quand le grade n'est pas paramétré (même règle que l'affectation). */
const FALLBACK_CHARGE = 9;

function localIso(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function sundayOf(iso: string): string {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() - d.getDay());
  return localIso(d);
}

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + days);
  return localIso(d);
}

function hoursOf(s: { creneau: { debut: string; fin: string } }): number {
  return Math.max(0, toMinutes(s.creneau.fin) - toMinutes(s.creneau.debut)) / 60;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Périmètre des statistiques : N1 = son département ; N2 = sa faculté (ou un département de sa
 * faculté) ; N3 = l'université (ou un département).
 */
export async function resolveStatsScope(actor: AuthUser, requested?: string): Promise<{ departements: string[]; all: string[] }> {
  if (actor.role === 'N1') {
    if (!actor.departement) throw new HttpError(403, 'Département non configuré.');
    return { departements: [actor.departement], all: [actor.departement] };
  }
  if (actor.role !== 'N2' && actor.role !== 'N3') throw new HttpError(403, 'Statistiques réservées aux responsables.');
  const all = await listFacultyDepartments(actor.role === 'N2' ? actor.faculte : undefined);
  if (requested) {
    if (!all.includes(requested)) throw new HttpError(403, 'Département hors de votre périmètre.');
    return { departements: [requested], all };
  }
  return { departements: all, all };
}

export interface StatsOverview {
  departements: string[];
  departementsDisponibles: string[];
  generatedAt: string;
  kpis: {
    tauxPresence: number;
    seancesTenues: number;
    absences: number;
    absencesInjustifiees: number;
    etudiantsAlerte: number;
    etudiantsPreavis: number;
    justificatifsEnAttente: number;
    absencesEnseignants: number;
    absencesEnseignantsEnAttente: number;
    emdPublies: number;
    etudiants: number;
  };
  presenceParSemaine: { semaine: string; taux: number; absences: number; seances: number }[];
  parDepartement: { departement: string; tauxPresence: number; alertes: number; preavis: number; absencesEnseignants: number; seancesTenues: number }[];
  parModule: { moduleId: string; intitule: string; departement: string; tauxPresence: number; absencesInjustifiees: number; alertes: number; seancesTenues: number }[];
  justificatifs: { en_attente: number; accepte: number; refuse: number };
  absencesEnseignants: {
    parStatut: Record<string, number>;
    parEnseignant: { nom: string; total: number; injustifiees: number }[];
    parMatiere: { intitule: string; total: number }[];
    aRattraper: number;
  };
  occupationSalles: { salle: string; heures: number; taux: number; occupes: number; total: number }[];
  parGroupe: { groupeId: string; libelle: string; departement: string; tauxPresence: number; alertes: number; seancesTenues: number }[];
  voeux: { departement: string; titre: string; soumis: number; attendus: number; couverture: number; surcharges: number; sousCharges: number; statut: string }[];
  prochainsEmd: Emd[];
}

async function safeRows<T>(promise: Promise<T[]>): Promise<T[]> {
  try {
    return await promise;
  } catch {
    return []; // table optionnelle (migration non appliquée)
  }
}

export async function getStatsOverview(actor: AuthUser, requested?: string): Promise<StatsOverview> {
  const scope = await resolveStatsScope(actor, requested);
  const depts = scope.departements;
  if (!depts.length) throw new HttpError(404, 'Aucun département dans votre périmètre.');

  const [groupRows, moduleRows, sessionRows, absentRows, justifRows, aeRows, emdRows] = await Promise.all([
    supabase.from('groupes').select('*, groupe_etudiants(etudiant_id, etudiant_nom, ordre)').in('departement', depts),
    supabase.from('modules').select('*').in('departement', depts),
    fetchAllRows((from, to) =>
      supabase
        .from('seances')
        .select('id, module_id, type, groupe_id, enseignant_id, salle_code, jour, heure_debut, heure_fin, statut, appel_clos_at, departement')
        .in('departement', depts)
        .in('statut', ['publiee', 'rattrapage'])
        .order('id')
        .range(from, to),
    ),
    fetchAllRows((from, to) =>
      supabase.from('presences').select('id, seance_id, etudiant_id').eq('statut', 'absent').in('departement', depts).order('id').range(from, to),
    ),
    fetchAllRows((from, to) =>
      supabase.from('justificatifs').select('presence_id, statut').in('departement', depts).order('presence_id').range(from, to),
    ),
    safeRows(
      fetchAllRows((from, to) =>
        supabase.from('absences_enseignants').select('enseignant_nom, statut, departement, action, seances(module_intitule)').in('departement', depts).order('id').range(from, to),
      ),
    ),
    safeRows(
      fetchAllRows((from, to) => supabase.from('emds').select('*').in('departement', depts).order('id').range(from, to)),
    ),
  ]);
  if (groupRows.error) throw new HttpError(500, groupRows.error.message);
  if (moduleRows.error) throw new HttpError(500, moduleRows.error.message);

  const groups = (groupRows.data || []).map((row) =>
    mapGroup(row, Array.isArray(row.groupe_etudiants) ? (row.groupe_etudiants as Record<string, unknown>[]) : []),
  );
  const modules = (moduleRows.data || []).map(mapModule);
  const moduleById = new Map(modules.map((m) => [m.id, m]));
  const groupSize = new Map(groups.map((g) => [g.id, g.etudiants.length]));
  const now = new Date();
  const toSession = (row: Record<string, unknown>) =>
    mapSession({ ...row, semestre: '', departement: row.departement, faculte: '', module_intitule: '', groupe_libelle: '', enseignant_nom: '', salle_libelle: '' });
  const sessions = sessionRows.map(toSession);
  // Séances tenues : terminées ou appel clôturé. Le taux de présence porte sur toutes les séances
  // tenues ; l'alerte ne compte que les séances retenues par la règle du module (CM ou non).
  const held = sessions.filter((s) => sessionEnd(s) <= now || s.appelClosAt);
  const heldById = new Map(held.map((s) => [s.id, s]));

  const accepted = new Set(justifRows.filter((j) => j.statut === 'accepte').map((j) => String(j.presence_id)));
  const absencesBySession = new Map<string, number>();
  const unjustified = new Map<string, number>();
  let absencesInjustifiees = 0;
  for (const row of absentRows) {
    const session = heldById.get(String(row.seance_id));
    if (!session) continue;
    absencesBySession.set(session.id, (absencesBySession.get(session.id) || 0) + 1);
    if (accepted.has(String(row.id))) continue;
    absencesInjustifiees += 1;
    const mod = moduleById.get(session.moduleId);
    if (!mod || !mod.absencesComptees || (session.type === 'CM' && !mod.compterAbsencesCm)) continue;
    const key = `${session.groupeId}|${session.moduleId}|${row.etudiant_id}`;
    unjustified.set(key, (unjustified.get(key) || 0) + 1);
  }

  const expected = (s: Session) => groupSize.get(s.groupeId) || 0;
  const rate = (list: Session[]) => {
    const total = list.reduce((n, s) => n + expected(s), 0);
    const absent = list.reduce((n, s) => n + (absencesBySession.get(s.id) || 0), 0);
    return { taux: total ? 1 - absent / total : 0, absences: absent };
  };

  // Seuils : alerte (≥ seuil) et préavis (seuil − 1).
  const alertKeys: { dept: string; moduleId: string; level: 'alerte' | 'preavis' }[] = [];
  for (const [key, count] of unjustified) {
    const moduleId = key.split('|')[1];
    const mod = moduleById.get(moduleId);
    if (!mod) continue;
    if (count > mod.seuilAbsences) alertKeys.push({ dept: mod.departement, moduleId, level: 'alerte' });
    else if (count === mod.seuilAbsences) alertKeys.push({ dept: mod.departement, moduleId, level: 'preavis' });
  }

  // Présence par semaine (8 dernières semaines d'étude avec des séances tenues).
  const byWeek = new Map<string, Session[]>();
  for (const s of held) byWeek.set(sundayOf(s.jour), [...(byWeek.get(sundayOf(s.jour)) || []), s]);
  const presenceParSemaine = [...byWeek.keys()]
    .sort()
    .slice(-8)
    .map((semaine) => {
      const list = byWeek.get(semaine)!;
      const r = rate(list);
      return { semaine, taux: r.taux, absences: r.absences, seances: list.length };
    });

  const parDepartement = depts.map((departement) => {
    const list = held.filter((s) => s.departement === departement);
    return {
      departement,
      tauxPresence: rate(list).taux,
      alertes: alertKeys.filter((a) => a.dept === departement && a.level === 'alerte').length,
      preavis: alertKeys.filter((a) => a.dept === departement && a.level === 'preavis').length,
      absencesEnseignants: aeRows.filter((a) => a.departement === departement && a.statut !== 'annulee').length,
      seancesTenues: list.length,
    };
  });

  const parModule = modules
    .map((mod) => {
      const list = held.filter((s) => s.moduleId === mod.id);
      return {
        moduleId: mod.id,
        intitule: mod.intitule,
        departement: mod.departement,
        tauxPresence: rate(list).taux,
        absencesInjustifiees: [...unjustified.entries()].filter(([k]) => k.split('|')[1] === mod.id).reduce((n, [, c]) => n + c, 0),
        alertes: alertKeys.filter((a) => a.moduleId === mod.id && a.level === 'alerte').length,
        seancesTenues: list.length,
      };
    })
    .filter((m) => m.seancesTenues > 0)
    .sort((a, b) => a.tauxPresence - b.tauxPresence);

  const justificatifs = { en_attente: 0, accepte: 0, refuse: 0 };
  for (const j of justifRows) {
    const statut = String(j.statut) as keyof typeof justificatifs;
    if (statut in justificatifs) justificatifs[statut] += 1;
  }

  const parStatut: Record<string, number> = {};
  const byTeacher = new Map<string, { nom: string; total: number; injustifiees: number }>();
  for (const a of aeRows) {
    const statut = String(a.statut);
    parStatut[statut] = (parStatut[statut] || 0) + 1;
    if (statut === 'annulee') continue;
    const entry = byTeacher.get(String(a.enseignant_nom)) || { nom: String(a.enseignant_nom), total: 0, injustifiees: 0 };
    entry.total += 1;
    if (statut === 'injustifiee') entry.injustifiees += 1;
    byTeacher.set(entry.nom, entry);
  }

  // TB-04 : même calcul que l'édition D-04 (créneaux occupés / créneaux de la grille).
  const occupancy = await getRoomOccupancy(actor, depts.length === 1 ? depts[0] : undefined);
  const occupationSalles = occupancy.salles.map((r) => ({ salle: r.salle, heures: round1(r.occupes * 1.5), taux: r.taux, occupes: r.occupes, total: r.total }));

  // TB-01 : taux par groupe.
  const parGroupe = groups
    .map((g) => {
      const list = held.filter((s) => s.groupeId === g.id);
      const alertes = [...unjustified.entries()].filter(([k, c]) => {
        const [gid, moduleId] = k.split('|');
        const mod = moduleById.get(moduleId);
        return gid === g.id && mod && c > mod.seuilAbsences;
      }).length;
      return { groupeId: g.id, libelle: g.libelle, departement: g.departement, tauxPresence: rate(list).taux, alertes, seancesTenues: list.length };
    })
    .filter((g) => g.seancesTenues > 0)
    .sort((a, b) => a.tauxPresence - b.tauxPresence);

  // TB-03 : charges et vœux (dernière campagne de chaque département).
  const voeux: { departement: string; titre: string; soumis: number; attendus: number; couverture: number; surcharges: number; sousCharges: number; statut: string }[] = [];
  for (const d of depts) {
    const { data: camp } = await supabase
      .from('campagnes_voeux')
      .select('id')
      .is('module_id', null)
      .eq('departement', d)
      .order('created_at', { ascending: false })
      .limit(1);
    if (!camp?.length) continue;
    try {
      const detail = await getCampaignDetail(String(camp[0].id), actor);
      const overview = await getAffectationOverview(String(camp[0].id), actor);
      const total = overview.affectations.length;
      voeux.push({
        departement: d,
        titre: detail.campagne.titre,
        soumis: detail.enseignants.filter((t) => t.soumis).length,
        attendus: detail.enseignants.length,
        couverture: total ? (total - overview.nonCouvertes) / total : 0,
        surcharges: overview.charges.filter((c) => c.surcharge).length,
        sousCharges: overview.charges.filter((c) => !c.vacataire && c.heuresBase < c.chargeReference * 0.5).length,
        statut: detail.campagne.affectationStatut === 'aucune' ? detail.campagne.statut : detail.campagne.affectationStatut,
      });
    } catch {
      // campagne hors périmètre ou incomplète : ignorée
    }
  }

  const today = localIso(now);
  const emds = emdRows.map((row) => ({
    id: String(row.id),
    moduleId: String(row.module_id),
    moduleIntitule: String(row.module_intitule),
    semestre: String(row.semestre),
    sectionKey: String(row.section_key),
    sectionLabel: String(row.section_label),
    groupeIds: (row.groupe_ids as string[]) || [],
    jour: String(row.jour),
    creneau: { debut: String(row.heure_debut).slice(0, 5), fin: String(row.heure_fin).slice(0, 5) },
    salles: (row.salles as string[]) || [],
    surveillants: (row.surveillants as string[]) || [],
    surveillantsNoms: (row.surveillants_noms as string[]) || [],
    effectif: Number(row.effectif || 0),
    capacite: Number(row.capacite || 0),
    statut: row.statut as Emd['statut'],
    departement: String(row.departement),
    faculte: String(row.faculte),
    createdAt: String(row.created_at),
    publishedAt: row.published_at ? String(row.published_at) : null,
  }));

  const overall = rate(held);
  return {
    departements: depts,
    departementsDisponibles: scope.all,
    generatedAt: now.toISOString(),
    kpis: {
      tauxPresence: overall.taux,
      seancesTenues: held.length,
      absences: overall.absences,
      absencesInjustifiees,
      etudiantsAlerte: alertKeys.filter((a) => a.level === 'alerte').length,
      etudiantsPreavis: alertKeys.filter((a) => a.level === 'preavis').length,
      justificatifsEnAttente: justificatifs.en_attente,
      absencesEnseignants: aeRows.filter((a) => a.statut !== 'annulee').length,
      absencesEnseignantsEnAttente: aeRows.filter((a) => ['presumee', 'declaree', 'regularisee'].includes(String(a.statut))).length,
      emdPublies: emds.filter((e) => e.statut === 'publiee').length,
      etudiants: new Set(groups.flatMap((g) => g.etudiants.map((s) => s.id))).size,
    },
    presenceParSemaine,
    parDepartement,
    parModule,
    justificatifs,
    absencesEnseignants: {
      parStatut,
      parEnseignant: [...byTeacher.values()].sort((a, b) => b.total - a.total).slice(0, 8),
      parMatiere: (() => {
        const m = new Map<string, number>();
        for (const a of aeRows) {
          if (a.statut === 'annulee' || a.statut === 'levee') continue;
          const intitule = (a.seances as { module_intitule?: string } | null)?.module_intitule || 'Période (plusieurs séances)';
          m.set(intitule, (m.get(intitule) || 0) + 1);
        }
        return [...m.entries()].map(([intitule, total]) => ({ intitule, total })).sort((a, b) => b.total - a.total);
      })(),
      aRattraper: aeRows.filter((a) => (a.statut === 'justifiee' || a.statut === 'injustifiee') && a.action !== 'remplacement').length,
    },
    occupationSalles,
    parGroupe,
    voeux,
    prochainsEmd: emds
      .filter((e) => e.statut === 'publiee' && e.jour >= today)
      .sort((a, b) => (a.jour + a.creneau.debut).localeCompare(b.jour + b.creneau.debut))
      .slice(0, 6),
  };
}

export interface RoomOccupancy {
  salle: string;
  type: string;
  capacite: number;
  occupes: number;
  total: number;
  taux: number;
  /** Grille de la semaine : [jour 0-4][créneau] → séance ou null. */
  grille: ({ moduleIntitule: string; type: string; groupeLibelle: string; enseignantNom: string; departement: string } | null)[][];
  creneaux: { debut: string; fin: string }[];
}

/**
 * D-04 / TB-04 : occupation d'une salle sur la semaine type = créneaux de la grille occupés /
 * créneaux de la grille (5 jours × nombre de créneaux). Même calcul pour l'édition et le tableau de bord.
 */
export async function getRoomOccupancy(actor: AuthUser, requested?: string, salle?: string): Promise<{ semaine: string; salles: RoomOccupancy[] }> {
  const scope = await resolveStatsScope(actor, requested);
  const departement = scope.departements[0];
  const [grilles, attributed, roomsRes, sessionRows] = await Promise.all([
    loadGrilles(departement),
    scope.departements.length === 1 ? getAttributedRoomCodes(departement) : Promise.resolve(null),
    supabase.from('salles').select('*').order('code'),
    fetchAllRows((from, to) =>
      supabase.from('seances').select('*').in('statut', ['publiee', 'rattrapage']).order('id').range(from, to),
    ),
  ]);
  const creneaux = grilles.normale?.creneaux || [];
  const sessions = sessionRows.map(mapSession);
  const semaine = typicalWeek(sessions.filter((s) => depts(scope).has(s.departement)));
  const week = sessions.filter((s) => s.jour >= semaine && s.jour <= addDays(semaine, 4));
  const used = new Set(week.filter((s) => depts(scope).has(s.departement)).map((s) => s.salleCode));
  let rooms = (roomsRes.data || []).map(mapRoom).filter((r) => r.statut !== 'maintenance');
  rooms = attributed ? rooms.filter((r) => attributed.has(r.code)) : rooms.filter((r) => used.has(r.code));
  if (salle) rooms = rooms.filter((r) => r.code === salle);
  const total = 5 * creneaux.length;
  const result = rooms.map((room) => {
    const grille = Array.from({ length: 5 }, (_, d) =>
      creneaux.map((slot) => {
        const s = week.find(
          (x) =>
            x.salleCode === room.code &&
            new Date(`${x.jour}T12:00:00Z`).getUTCDay() === d &&
            toMinutes(x.creneau.debut) < toMinutes(slot.fin) &&
            toMinutes(slot.debut) < toMinutes(x.creneau.fin),
        );
        return s ? { moduleIntitule: s.moduleIntitule, type: s.type, groupeLibelle: s.groupeLibelle, enseignantNom: s.enseignantNom, departement: s.departement } : null;
      }),
    );
    const occupes = grille.flat().filter(Boolean).length;
    return { salle: room.code, type: room.type || 'td', capacite: room.capacite, occupes, total, taux: total ? occupes / total : 0, grille, creneaux };
  });
  return { semaine, salles: result.sort((a, b) => b.taux - a.taux) };
}

function depts(scope: { departements: string[] }): Set<string> {
  return new Set(scope.departements);
}

/** Semaine type : la semaine d'étude (à partir d'aujourd'hui, sur 6 semaines) qui compte le plus de séances. */
function typicalWeek(sessions: Session[]): string {
  const start = sundayOf(localIso(new Date()));
  let best = start;
  let bestCount = -1;
  for (let w = 0; w < 6; w += 1) {
    const sunday = addDays(start, 7 * w);
    const count = sessions.filter((s) => s.jour >= sunday && s.jour <= addDays(sunday, 4)).length;
    if (count > bestCount) {
      best = sunday;
      bestCount = count;
    }
  }
  return best;
}

export interface TeacherLoad {
  enseignantId: string;
  nom: string;
  grade: string | null;
  departement: string;
  heuresHebdo: number;
  parType: Record<SessionType, number>;
  heuresBase: number;
  chargeReference: number;
  heuresComplementaires: number;
  surcharge: boolean;
  sousCharge: boolean;
  nbSeances: number;
  seances: Session[];
  ponderations: Record<SessionType, number>;
}

/** Charges des enseignants calculées depuis l'EDT publié (semaine type), pondérées (RG-15) et comparées à la référence (RG-18). */
export async function getTeacherLoads(actor: AuthUser, requested?: string): Promise<{ semaine: string; departements: string[]; departementsDisponibles: string[]; charges: TeacherLoad[] }> {
  // A2 : sa propre charge (matrice RBAC, « ses propres données »).
  const own = actor.role === 'A2';
  const scope = own ? { departements: [actor.departement || ''], all: [actor.departement || ''] } : await resolveStatsScope(actor, requested);
  const depts = scope.departements;
  const teacherQuery = own
    ? supabase.from('users').select('*').eq('id', actor.uid)
    : supabase.from('users').select('*').eq('profil', 'A2').in('departement', depts).order('nom');
  const [{ data: teacherRows, error: tErr }, sessionRows] = await Promise.all([
    teacherQuery,
    fetchAllRows((from, to) =>
      // Un enseignant peut intervenir dans plusieurs départements : on compte toutes ses séances.
      (own
        ? supabase.from('seances').select('*').eq('enseignant_id', actor.uid)
        : supabase.from('seances').select('*').in('statut', ['publiee', 'rattrapage'])
      )
        .in('statut', ['publiee', 'rattrapage'])
        .order('id')
        .range(from, to),
    ),
  ]);
  if (tErr) throw new HttpError(500, tErr.message);
  const sessions = sessionRows.map(mapSession);
  const semaine = typicalWeek(sessions);
  const weekSessions = sessions
    .filter((s) => s.jour >= semaine && s.jour <= addDays(semaine, 4))
    .sort((a, b) => (a.jour + a.creneau.debut).localeCompare(b.jour + b.creneau.debut));

  const perDept = new Map<string, { ponderations: Record<SessionType, number>; charges: Map<string, number> }>();
  for (const d of depts) {
    const [ponderations, charges] = await Promise.all([loadPonderations(d), loadCharges(d)]);
    perDept.set(d, { ponderations, charges: new Map(charges.map((c) => [c.grade, c.volumeHebdo])) });
  }

  const charges: TeacherLoad[] = (teacherRows || []).map((row) => {
    const id = String(row.id);
    const departement = String(row.departement);
    const grade = row.grade ? String(row.grade) : null;
    const cfg = perDept.get(departement) || perDept.values().next().value!;
    const mine = weekSessions.filter((s) => s.enseignantId === id);
    // RG-15 : (Nb CM + Nb TD × pondération TD + Nb TP × pondération TP) × 1,5 h.
    const count: Record<SessionType, number> = { CM: 0, TD: 0, TP: 0 };
    for (const s of mine) count[s.type] += 1;
    const parType: Record<SessionType, number> = { CM: count.CM * 1.5, TD: count.TD * 1.5, TP: count.TP * 1.5 };
    const heuresHebdo = parType.CM + parType.TD + parType.TP;
    const heuresBase = (count.CM + count.TD * cfg.ponderations.TD + count.TP * cfg.ponderations.TP) * 1.5;
    const chargeReference = cfg.charges.get(grade || '') ?? FALLBACK_CHARGE;
    const extra = Math.max(0, heuresBase - chargeReference);
    return {
      enseignantId: id,
      nom: String(row.nom),
      grade,
      departement,
      heuresHebdo: round1(heuresHebdo),
      parType: { CM: round1(parType.CM), TD: round1(parType.TD), TP: round1(parType.TP) },
      heuresBase: round1(heuresBase),
      chargeReference,
      heuresComplementaires: round1(extra),
      surcharge: extra > 0.05,
      sousCharge: heuresBase < chargeReference * 0.5,
      nbSeances: mine.length,
      seances: mine,
      ponderations: cfg.ponderations,
    };
  });
  charges.sort((a, b) => b.heuresBase - a.heuresBase);
  return { semaine, departements: depts, departementsDisponibles: scope.all, charges };
}

