import { createClient } from '@supabase/supabase-js';
import type { Notification, Presence, Session } from '../shared/types';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error(
    'VITE_SUPABASE_URL et VITE_SUPABASE_PUBLISHABLE_KEY doivent être définis.',
  );
}

export const supabase = createClient(supabaseUrl, supabaseKey);

export function mapSessionRow(row: Record<string, unknown>): Session {
  return {
    id: String(row.id),
    moduleId: String(row.module_id),
    type: row.type as Session['type'],
    groupeId: String(row.groupe_id),
    enseignantId: String(row.enseignant_id),
    salleCode: String(row.salle_code),
    jour: String(row.jour),
    creneau: {
      debut: String(row.heure_debut).slice(0, 5),
      fin: String(row.heure_fin).slice(0, 5),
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
  };
}

export function mapPresenceRow(row: Record<string, unknown>): Presence {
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

export function mapNotificationRow(row: Record<string, unknown>): Notification {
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
