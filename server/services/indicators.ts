import type { AuthUser } from '../auth.js';
import { supabase } from '../supabase.js';
import { HttpError } from '../utils.js';
import { listFacultyDepartments } from './settings.js';
import { getAffectationOverview } from './voeuxDept.js';

export interface DepartmentIndicators {
  departement: string;
  seancesPubliees: number;
  seancesBrouillon: number;
  appelsEffectues: number;
  tauxPresence: number;
  absencesEtudiants: number;
  justificatifsEnAttente: number;
  absencesEnseignants: number;
  absencesEnseignantsEnAttente: number;
  remplacements: number;
  emdPublies: number;
  emdBrouillons: number;
  etudiantsEndettes: number;
  heuresComplementaires: number;
  vacataires: number;
}

async function safeRows<T = Record<string, unknown>>(
  promise: PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const { data, error } = await promise;
  if (error) return []; // table optionnelle (migration non appliquée) : indicateur à 0
  return data || [];
}

/** Indicateurs agrégés par département (tableaux de bord N1 / N2 / N3). */
export async function getIndicators(actor: AuthUser, semestre: string): Promise<DepartmentIndicators[]> {
  let departements: string[];
  if (actor.role === 'N1') departements = actor.departement ? [actor.departement] : [];
  else if (actor.role === 'N2') departements = await listFacultyDepartments(actor.faculte);
  else if (actor.role === 'N3') departements = await listFacultyDepartments();
  else throw new HttpError(403, 'Indicateurs réservés aux responsables.');
  if (!departements.length) return [];

  const [seances, presences, justificatifs, absences, emds, dettes, affectations] = await Promise.all([
    safeRows(supabase.from('seances').select('departement, statut, appel_clos_at').eq('semestre', semestre).in('departement', departements)),
    safeRows(supabase.from('presences').select('departement, statut').in('departement', departements)),
    safeRows(supabase.from('justificatifs').select('departement, statut').in('departement', departements)),
    safeRows(supabase.from('absences_enseignants').select('departement, statut, action').in('departement', departements)),
    safeRows(supabase.from('emds').select('departement, statut').eq('semestre', semestre).in('departement', departements)),
    safeRows(supabase.from('inscriptions_dettes').select('departement').in('departement', departements)),
    safeRows(supabase.from('affectations').select('departement, enseignant_id, vacataire, enseignant_nom, statut').eq('statut', 'validee').in('departement', departements)),
  ]);

  // Heures complémentaires : dernière affectation validée de chaque département.
  const extraByDept = new Map<string, number>();
  const campaigns = await safeRows(
    supabase
      .from('campagnes_voeux')
      .select('id, departement, validated_at')
      .is('module_id', null)
      .eq('affectation_statut', 'validee')
      .in('departement', departements)
      .order('validated_at', { ascending: false }),
  );
  for (const row of campaigns as { id: string; departement: string }[]) {
    if (extraByDept.has(row.departement)) continue;
    try {
      const overview = await getAffectationOverview(row.id, actor);
      extraByDept.set(
        row.departement,
        Math.round(overview.charges.reduce((sum, c) => sum + c.heuresComplementaires, 0) * 100) / 100,
      );
    } catch {
      extraByDept.set(row.departement, 0);
    }
  }

  return departements.map((departement) => {
    const of = <T extends { departement?: unknown }>(rows: T[]) => rows.filter((r) => r.departement === departement);
    const s = of(seances as { departement: string; statut: string; appel_clos_at: string | null }[]);
    const p = of(presences as { departement: string; statut: string }[]);
    const j = of(justificatifs as { departement: string; statut: string }[]);
    const a = of(absences as { departement: string; statut: string; action: string }[]);
    const e = of(emds as { departement: string; statut: string }[]);
    const aff = of(affectations as { departement: string; vacataire: boolean; enseignant_nom: string | null }[]);
    const presents = p.filter((r) => r.statut === 'present').length;
    return {
      departement,
      seancesPubliees: s.filter((r) => r.statut === 'publiee' || r.statut === 'rattrapage').length,
      seancesBrouillon: s.filter((r) => r.statut === 'brouillon').length,
      appelsEffectues: s.filter((r) => r.appel_clos_at).length,
      tauxPresence: p.length ? presents / p.length : 0,
      absencesEtudiants: p.length - presents,
      justificatifsEnAttente: j.filter((r) => r.statut === 'en_attente').length,
      absencesEnseignants: a.filter((r) => r.statut !== 'annulee').length,
      absencesEnseignantsEnAttente: a.filter((r) => ['presumee', 'declaree', 'regularisee'].includes(r.statut)).length,
      remplacements: a.filter((r) => r.action === 'remplacement').length,
      emdPublies: e.filter((r) => r.statut === 'publiee').length,
      emdBrouillons: e.filter((r) => r.statut === 'brouillon').length,
      etudiantsEndettes: of(dettes as { departement: string }[]).length,
      heuresComplementaires: extraByDept.get(departement) || 0,
      vacataires: new Set(aff.filter((r) => r.vacataire).map((r) => r.enseignant_nom)).size,
    };
  });
}
