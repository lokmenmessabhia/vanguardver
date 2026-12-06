import type { Affectation, ChargeEnseignant } from '../../shared/types';

export interface ChargeRecapLine {
  moduleIntitule: string;
  type: string;
  cibles: string[];
  heuresHebdo: number;
}

export interface ChargeRecapTeacher {
  charge: ChargeEnseignant;
  lignes: ChargeRecapLine[];
  /** Somme des heures des lignes : identique à charge.heuresHebdo (V-08 = V-04). */
  totalLignes: number;
}

/** V-08 : charges par enseignant puis par matière et type, à partir de l'affectation (V-04). */
export function buildChargeRecap(affectations: Affectation[], charges: ChargeEnseignant[]): ChargeRecapTeacher[] {
  return [...charges]
    .sort((a, b) => a.enseignantNom.localeCompare(b.enseignantNom, 'fr'))
    .map((charge) => {
      const byKey = new Map<string, ChargeRecapLine>();
      for (const a of affectations) {
        if (a.enseignantId !== charge.enseignantId) continue;
        const key = `${a.moduleIntitule}|${a.type}`;
        const line = byKey.get(key) || { moduleIntitule: a.moduleIntitule, type: a.type, cibles: [], heuresHebdo: 0 };
        line.cibles.push(a.cibleLibelle);
        line.heuresHebdo = Math.round((line.heuresHebdo + a.heuresHebdo) * 100) / 100;
        byKey.set(key, line);
      }
      const lignes = [...byKey.values()].sort((a, b) => a.moduleIntitule.localeCompare(b.moduleIntitule, 'fr') || a.type.localeCompare(b.type));
      const totalLignes = Math.round(lignes.reduce((sum, l) => sum + l.heuresHebdo, 0) * 100) / 100;
      return { charge, lignes, totalLignes };
    });
}
