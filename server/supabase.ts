import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import type {
  Group,
  Justification,
  Module,
  Notification,
  Presence,
  Resource,
  ResourceVersion,
  Room,
  Session,
  StudentRef,
  UserProfile,
} from '../shared/types.js';

const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const supabaseSecretKey =
  process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseSecretKey) {
  throw new Error(
    'SUPABASE_URL et SUPABASE_SECRET_KEY doivent être définis dans l’environnement.',
  );
}

export const supabase = createClient(supabaseUrl, supabaseSecretKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
});

export function toHm(value: string): string {
  return String(value).slice(0, 5);
}

export function mapUserProfile(row: Record<string, unknown>): UserProfile {
  return {
    id: String(row.id),
    nom: String(row.nom),
    profil: row.profil as UserProfile['profil'],
    departement: String(row.departement),
    faculte: String(row.faculte),
    grade: row.grade ? String(row.grade) : null,
    email: row.email ? String(row.email) : null,
  };
}

export function mapGroup(
  row: Record<string, unknown>,
  members: Record<string, unknown>[] = [],
): Group {
  const etudiants: StudentRef[] = [...members]
    .sort((a, b) => Number(a.ordre ?? 0) - Number(b.ordre ?? 0))
    .map((m) => ({
      id: String(m.etudiant_id),
      nom: String(m.etudiant_nom),
    }));

  return {
    id: String(row.id),
    libelle: String(row.libelle),
    specialite: String(row.specialite),
    niveau: String(row.niveau),
    section: String(row.section),
    etudiants,
    departement: String(row.departement),
    faculte: String(row.faculte),
  };
}

export function mapModule(row: Record<string, unknown>): Module {
  return {
    id: String(row.id),
    intitule: String(row.intitule),
    niveau: String(row.niveau),
    volumes: {
      cm: Number(row.volume_cm ?? 0),
      td: Number(row.volume_td ?? 0),
      tp: Number(row.volume_tp ?? 0),
    },
    seuilAbsence: Number(row.seuil_absence ?? 0.25),
    seuilAbsences: Number(row.seuil_absences ?? 5),
    absencesComptees: row.absences_comptees === undefined ? true : Boolean(row.absences_comptees),
    compterAbsencesCm: Boolean(row.compter_absences_cm ?? false),
    departement: String(row.departement),
    faculte: String(row.faculte),
    specialite: String(row.specialite),
  };
}

/** Repli tant que la migration 0019 (salles.type) n'est pas appliquée. */
export function roomTypeFromCode(code: string): NonNullable<Room['type']> {
  if (/^AMPHI/i.test(code)) return 'amphi';
  if (/LAB/i.test(code)) return 'labo';
  return 'td';
}

export function mapRoom(row: Record<string, unknown>): Room {
  return {
    code: String(row.code),
    batiment: String(row.batiment),
    type: (row.type as Room['type']) || roomTypeFromCode(String(row.code)),
    capacite: Number(row.capacite),
    equipements: Array.isArray(row.equipements)
      ? row.equipements.map((item) => String(item))
      : [],
    statut: row.statut as Room['statut'],
  };
}

export function mapSession(row: Record<string, unknown>): Session {
  return {
    id: String(row.id),
    moduleId: String(row.module_id),
    type: row.type as Session['type'],
    groupeId: String(row.groupe_id),
    enseignantId: String(row.enseignant_id),
    salleCode: String(row.salle_code),
    jour: String(row.jour),
    creneau: {
      debut: toHm(String(row.heure_debut)),
      fin: toHm(String(row.heure_fin)),
    },
    semestre: String(row.semestre),
    statut: row.statut as Session['statut'],
    departement: String(row.departement),
    faculte: String(row.faculte),
    moduleIntitule: String(row.module_intitule),
    groupeLibelle: String(row.groupe_libelle),
    enseignantNom: String(row.enseignant_nom),
    salleLibelle: String(row.salle_libelle),
    createdAt: row.created_at ? String(row.created_at) : undefined,
    publishedAt: row.published_at ? String(row.published_at) : undefined,
    appelClosAt: row.appel_clos_at ? String(row.appel_clos_at) : undefined,
    replacesSeanceId: row.replaces_seance_id ? String(row.replaces_seance_id) : undefined,
    enseignantAbsent: (row.enseignant_absent as Session['enseignantAbsent']) || null,
  };
}

export function mapPresence(row: Record<string, unknown>): Presence {
  return {
    id: String(row.id),
    seanceId: String(row.seance_id),
    etudiantId: String(row.etudiant_id),
    etudiantNom: String(row.etudiant_nom),
    statut: row.statut as Presence['statut'],
    mode: row.mode as Presence['mode'],
    validation: row.validation ? (row.validation as Presence['validation']) : undefined,
    horodatage: String(row.horodatage),
    moduleId: String(row.module_id),
    groupeId: String(row.groupe_id),
    enseignantId: String(row.enseignant_id),
    departement: String(row.departement),
    faculte: String(row.faculte),
  };
}

export function mapJustification(row: Record<string, unknown>): Justification {
  return {
    id: String(row.id),
    presenceId: String(row.presence_id),
    seanceId: String(row.seance_id),
    etudiantId: String(row.etudiant_id),
    etudiantNom: String(row.etudiant_nom),
    moduleId: String(row.module_id),
    moduleIntitule: String(row.module_intitule),
    fichier: String(row.fichier),
    fichierNom: String(row.fichier_nom),
    statut: row.statut as Justification['statut'],
    motif: String(row.motif ?? ''),
    validateurId: row.validateur_id ? String(row.validateur_id) : null,
    submittedAt: String(row.submitted_at),
    decidedAt: row.decided_at ? String(row.decided_at) : null,
    departement: String(row.departement),
    faculte: String(row.faculte),
    enseignantId: String(row.enseignant_id),
    seanceDate: String(row.seance_date),
  };
}

export function mapResource(row: Record<string, unknown>): Resource {
  return {
    id: String(row.id),
    moduleId: String(row.module_id),
    intitule: String(row.intitule),
    type: row.type as Resource['type'],
    version: Number(row.version),
    fichier: String(row.fichier),
    fichierNom: String(row.fichier_nom),
    mime: String(row.mime),
    taille: Number(row.taille),
    auteurId: String(row.auteur_id),
    auteurNom: String(row.auteur_nom),
    date: String(row.date),
    audienceGroupeId: row.audience_groupe_id ? String(row.audience_groupe_id) : null,
    departement: String(row.departement),
    faculte: String(row.faculte),
    moduleIntitule: String(row.module_intitule),
    currentVersion: Number(row.current_version),
    telechargements: Number(row.telechargements ?? 0),
  };
}

export function mapResourceVersion(row: Record<string, unknown>): ResourceVersion {
  return {
    id: String(row.id),
    version: Number(row.version),
    fichier: String(row.fichier),
    fichierNom: String(row.fichier_nom),
    mime: String(row.mime),
    taille: Number(row.taille),
    auteurId: String(row.auteur_id),
    auteurNom: String(row.auteur_nom),
    date: String(row.date),
    commentaire: row.commentaire ? String(row.commentaire) : undefined,
  };
}

export function mapNotification(row: Record<string, unknown>): Notification {
  return {
    id: String(row.id),
    type: row.type as Notification['type'],
    titre: String(row.titre),
    message: String(row.message),
    lien: row.lien ? String(row.lien) : undefined,
    readAt: row.read_at ? String(row.read_at) : null,
    createdAt: String(row.created_at),
  };
}

/**
 * PostgREST renvoie au plus 1 000 lignes par requête : on pagine pour les tables volumineuses
 * (présences, séances, justificatifs). `build` reçoit la plage à charger et doit trier sur une
 * colonne unique pour une pagination stable.
 */
export async function fetchAllRows<T = Record<string, unknown>>(
  build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  pageSize = 1000,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await build(from, from + pageSize - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data || []));
    if (!data || data.length < pageSize) return rows;
  }
}
