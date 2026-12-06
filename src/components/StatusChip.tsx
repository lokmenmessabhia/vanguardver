import Chip from '@mui/material/Chip';
import { useI18n } from '../i18n';

const MAP: Record<string, { label: string; color: 'success' | 'warning' | 'error' | 'info' | 'default' }> = {
  brouillon: { label: 'Brouillon', color: 'warning' },
  publiee: { label: 'Publiée', color: 'success' },
  rattrapage: { label: 'Rattrapage', color: 'info' },
  annulee: { label: 'Annulée', color: 'error' },
  present: { label: 'Présent', color: 'success' },
  absent: { label: 'Absent', color: 'error' },
  en_attente: { label: 'En attente', color: 'warning' },
  accepte: { label: 'Accepté', color: 'success' },
  refuse: { label: 'Refusé', color: 'error' },
  // Absences enseignants
  presumee: { label: 'Présumée', color: 'warning' },
  declaree: { label: 'Déclarée', color: 'info' },
  regularisee: { label: 'Régularisée', color: 'info' },
  justifiee: { label: 'Justifiée', color: 'success' },
  injustifiee: { label: 'Non justifiée', color: 'error' },
  levee: { label: 'Levée', color: 'default' },
  absent_presume: { label: 'Enseignant absent présumé', color: 'warning' },
  enseignant_absent: { label: 'Enseignant absent', color: 'error' },
  // Dettes
  a_choisir: { label: 'Groupe à choisir', color: 'warning' },
  inscrit: { label: 'Inscrit', color: 'success' },
  // Vœux & affectation
  ouverte: { label: 'Ouverte', color: 'success' },
  closee: { label: 'Clôturée', color: 'default' },
  aucune: { label: 'Non lancée', color: 'default' },
  proposee: { label: 'Proposée', color: 'warning' },
  validee: { label: 'Validée', color: 'success' },
};

export function StatusChip({ value, size = 'small' }: { value: string; size?: 'small' | 'medium' }) {
  const { tr } = useI18n();
  const entry = MAP[value] || { label: value, color: 'default' as const };
  return <Chip label={tr(entry.label)} color={entry.color} size={size} variant="outlined" />;
}
