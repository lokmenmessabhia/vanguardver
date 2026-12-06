/**
 * RG-11 / RG-12 : niveau d'absentéisme d'un étudiant dans une matière.
 * Le seuil est le nombre d'absences injustifiées autorisées (5 par défaut) :
 * à la dernière absence autorisée → préavis ; au-delà → alerte. Matière non comptée → rien.
 */
export type AbsenceLevel = 'aucun' | 'preavis' | 'alerte';

export function absenceLevel(unjustified: number, seuil: number, comptee = true): AbsenceLevel {
  if (!comptee) return 'aucun';
  if (unjustified > seuil) return 'alerte';
  if (unjustified === seuil) return 'preavis';
  return 'aucun';
}
