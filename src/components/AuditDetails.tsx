import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { useI18n } from '../i18n';

/** Libellés lisibles des clés de métadonnées du journal (RG-16). */
const KEY_LABELS: Record<string, string> = {
  motif: 'Motif',
  avis: 'Avis',
  adjoint: 'Adjoint',
  perimetres: 'Droits délégués',
  du: 'Du',
  au: 'Au',
  pourCompteDe: 'Pour le compte de',
  moduleId: 'Module',
  moduleIntitule: 'Module',
  etudiantId: 'Étudiant',
  etudiantNom: 'Étudiant',
  groupeId: 'Groupe',
  enseignantId: 'Enseignant',
  remplacantId: 'Remplaçant',
  remplacantNom: 'Remplaçant',
  ancien: 'Ancien enseignant',
  remplacant: 'Remplaçant',
  statut: 'Statut',
  decision: 'Décision',
  action: 'Suite',
  jour: 'Date',
  creneau: 'Créneau',
  salle: 'Salle',
  salles: 'Salles',
  surveillants: 'Surveillants',
  type: 'Type',
  semestre: 'Semestre',
  published: 'Séances publiées',
  notified: 'Personnes notifiées',
  notifies: 'Personnes notifiées',
  deleted: 'Supprimées',
  updatedCount: 'Séances modifiées',
  scope: 'Portée',
  recurrence: 'Récurrence',
  weeks: 'Semaines',
  tauxInjustifie: 'Taux injustifié',
  seuil: 'Seuil',
  ancienSeuil: 'Ancien seuil',
  nouveauSeuil: 'Nouveau seuil',
  avant: 'Avant',
  apres: 'Après',
  verificationCode: 'Référence',
  progresKey: 'Clé PROGRES',
  choix: 'Choix',
  relances: 'Relances',
  unites: 'Unités',
  heuresComplementaires: 'Heures complémentaires',
  creneaux: 'Créneaux',
  pause: 'Pause',
  dateDebut: 'Du',
  dateFin: 'Au',
  libelle: 'Libellé',
  seances: 'Séances',
  conflicts: 'Conflits',
  indisponibles: 'Créneaux indisponibles',
  vacataireNom: 'Vacataire',
  sectionKey: 'Section',
  seriesId: 'Série',
  datesExclues: 'Dates exclues',
  seancesRamadan: 'Séances en grille Ramadan',
  auto: 'Surveillants automatiques',
};

const VALUE_LABELS: Record<string, string> = {
  accepte: 'accepté',
  refuse: 'refusé',
  en_attente: 'en attente',
  justifiee: 'justifiée',
  injustifiee: 'non justifiée',
  levee: 'levée',
  remplacement: 'remplacement',
  rattrapage: 'rattrapage',
  aucune: 'aucune',
  confirmee: 'confirmée',
  rejetee: 'rejetée',
  series: 'toute la série',
  single: 'cette séance',
  hebdomadaire: 'hebdomadaire',
  ponctuelle: 'ponctuelle',
};

/** « SEANCE_DEPLACEE » → « Séance déplacée » (repli lisible pour les codes d'action). */
const ACTION_LABELS: Record<string, string> = {
  'delegation.create': 'Délégation accordée',
  'delegation.revoke': 'Délégation révoquée',
};

export function auditActionLabel(code: string): string {
  if (ACTION_LABELS[code]) return ACTION_LABELS[code];
  const text = code.toLowerCase().replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function formatValue(key: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'boolean') return value ? 'oui' : 'non';
  if (typeof value === 'number') {
    if (key === 'tauxInjustifie' || ((key === 'seuil' || key.endsWith('Seuil')) && value > 0 && value < 1)) return `${Math.round(value * 100)} %`;
    return String(value);
  }
  if (typeof value === 'string') return VALUE_LABELS[value] || value;
  if (Array.isArray(value)) {
    return value
      .map((v) => (typeof v === 'object' && v ? formatObject(v as Record<string, unknown>) : formatValue(key, v)))
      .filter(Boolean)
      .join(', ');
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if ('debut' in obj && 'fin' in obj && Object.keys(obj).length === 2) return `${obj.debut}–${obj.fin}`;
    return formatObject(obj);
  }
  return String(value);
}

function formatObject(obj: Record<string, unknown>): string {
  if ('message' in obj && typeof obj.message === 'string') return obj.message;
  return Object.entries(obj)
    .map(([k, v]) => {
      const text = formatValue(k, v);
      return text ? `${KEY_LABELS[k] || k} : ${text}` : '';
    })
    .filter(Boolean)
    .join(' · ');
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Ordre d'affichage : la comparaison avant / après d'abord, puis les autres informations. */
const FIRST_KEYS = ['motif', 'avis', 'decision', 'statut'];

/**
 * Comparaison « Avant / Après » : une ligne par champ, deux colonnes, les valeurs modifiées
 * sont mises en évidence.
 */
function BeforeAfter({ avant, apres, fontSize }: { avant: Record<string, unknown>; apres: Record<string, unknown>; fontSize: string }) {
  const { tr } = useI18n();
  const keys = [...new Set([...Object.keys(avant), ...Object.keys(apres)])];
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: 'auto minmax(0, 1fr) minmax(0, 1fr)',
        border: 1,
        borderColor: 'divider',
        borderRadius: 1,
        overflow: 'hidden',
        fontSize,
      }}
      role="table"
      aria-label={tr('Avant et après la modification')}
    >
      {['', tr('Avant'), tr('Après')].map((h, i) => (
        <Box key={i} role="columnheader" sx={{ px: 1, py: 0.5, bgcolor: 'action.hover', fontWeight: 600, color: 'text.primary' }}>
          {h}
        </Box>
      ))}
      {keys.map((k) => {
        const before = formatValue(k, avant[k]) || '—';
        const after = formatValue(k, apres[k]) || '—';
        const changed = before !== after;
        return (
          <Box key={k} role="row" sx={{ display: 'contents' }}>
            <Box role="rowheader" sx={{ px: 1, py: 0.5, borderTop: 1, borderColor: 'divider', fontWeight: 600, color: 'text.primary', whiteSpace: 'nowrap' }}>
              {tr(KEY_LABELS[k] || k)}
            </Box>
            <Box role="cell" sx={{ px: 1, py: 0.5, borderTop: 1, borderColor: 'divider', color: 'text.secondary', textDecoration: changed ? 'line-through' : 'none' }}>
              {before}
            </Box>
            <Box
              role="cell"
              sx={{ px: 1, py: 0.5, borderTop: 1, borderColor: 'divider', color: changed ? 'text.primary' : 'text.secondary', fontWeight: changed ? 600 : 400 }}
            >
              {after}
            </Box>
          </Box>
        );
      })}
    </Box>
  );
}

/** Détails d'une entrée du journal : comparaison avant / après, puis une ligne séparée par information. */
export function AuditDetails({ metadata, compact = false }: { metadata?: Record<string, unknown>; compact?: boolean }) {
  const { tr } = useI18n();
  const meta = metadata || {};
  const fontSize = compact ? '0.75rem' : '0.8rem';
  const hasComparison = isPlainObject(meta.avant) && isPlainObject(meta.apres);
  const rank = (k: string) => (FIRST_KEYS.includes(k) ? FIRST_KEYS.indexOf(k) : FIRST_KEYS.length);
  const entries = Object.entries(meta)
    .filter(([key]) => !(hasComparison && (key === 'avant' || key === 'apres')))
    .sort(([a], [b]) => rank(a) - rank(b))
    .map(([key, value]) => {
      // Objet imbriqué : un sous-champ par ligne plutôt qu'une phrase « a · b · c ».
      let lines: { label: string; text: string }[] | null = null;
      if (isPlainObject(value) && !('debut' in value && 'fin' in value && Object.keys(value).length === 2)) {
        lines = Object.entries(value).map(([k, v]) => ({ label: KEY_LABELS[k] || k, text: formatValue(k, v) })).filter((l) => l.text);
      } else if (Array.isArray(value) && value.some(isPlainObject)) {
        // Liste de contraintes / conflits : un élément par ligne.
        lines = value.map((v) => ({ label: '', text: isPlainObject(v) ? formatObject(v) : formatValue(key, v) })).filter((l) => l.text);
      }
      return { key, label: KEY_LABELS[key] || key, text: formatValue(key, value), lines };
    })
    .filter((e) => e.text);
  if (!entries.length && !hasComparison) return <Typography variant="caption" color="text.secondary">—</Typography>;
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75, fontSize, color: 'text.secondary' }}>
      {hasComparison && <BeforeAfter avant={meta.avant as Record<string, unknown>} apres={meta.apres as Record<string, unknown>} fontSize={fontSize} />}
      {entries.length > 0 && (
        <Box component="dl" sx={{ m: 0 }}>
          {entries.map((e, i) => (
            <Box
              key={e.key}
              sx={{
                display: 'grid',
                gridTemplateColumns: 'minmax(110px, auto) 1fr',
                columnGap: 1,
                py: 0.5,
                borderTop: i ? 1 : 0,
                borderColor: 'divider',
              }}
            >
              <Box component="dt" sx={{ fontWeight: 600, color: 'text.primary' }}>{tr(e.label)}</Box>
              <Box component="dd" sx={{ m: 0, overflowWrap: 'anywhere' }}>
                {e.lines ? (
                  e.lines.map((l, j) =>
                    l.label ? (
                      <Box key={`${l.label}-${j}`}>
                        <Box component="span" sx={{ color: 'text.primary' }}>{tr(l.label)}</Box> : {l.text}
                      </Box>
                    ) : (
                      <Box key={j} sx={{ pl: 1.25, position: 'relative', '&::before': { content: '"•"', position: 'absolute', left: 0 } }}>
                        {l.text}
                      </Box>
                    ),
                  )
                ) : (
                  e.text
                )}
              </Box>
            </Box>
          ))}
        </Box>
      )}
    </Box>
  );
}
