import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import { apiFetch } from '../api';
import { SEMESTER } from '../constants';
import { useI18n } from '../i18n';

interface ReportItem {
  niveau: 'bloquant' | 'avertissement';
  type: string;
  message: string;
  seanceId: string;
  moduleIntitule: string;
  groupeLibelle: string;
  jour: string;
  creneau: { debut: string; fin: string };
  statut: string;
}

interface Report {
  bloquants: ReportItem[];
  avertissements: ReportItem[];
  brouillons: number;
  publiable: boolean;
}

const TYPE_LABELS: Record<string, string> = {
  enseignant: 'Enseignant',
  salle: 'Salle',
  section: 'Section',
  groupe: 'Groupe',
  capacite: 'Capacité',
  type_salle: 'Type de salle',
  emd: 'EMD',
  endette: 'Étudiant endetté',
};

/** E-05 : rapport de conflits de l'EDT complet, à consulter avant publication. */
export function ConflictReportDialog({ open, onClose, onPublish }: { open: boolean; onClose: () => void; onPublish?: () => void }) {
  const { tr, lang } = useI18n();
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const locale = lang === 'ar' ? 'ar-DZ' : lang === 'en' ? 'en-US' : 'fr-FR';
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setReport(null);
    setError(null);
    apiFetch<Report>(`/timetable/conflicts?semestre=${encodeURIComponent(SEMESTER)}`)
      .then(setReport)
      .catch((err) => setError(err instanceof Error ? err.message : tr('Rapport indisponible.')));
  }, [open, tr]);

  const fmt = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' });
  const list = (items: ReportItem[], color: 'error' | 'warning') => (
    <Stack spacing={1}>
      {items.map((c, i) => (
        <Box key={`${c.seanceId}-${c.type}-${i}`} sx={{ borderInlineStart: 4, borderColor: `${color}.main`, pl: 1.5, py: 0.5 }}>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <Chip size="small" color={color} variant="outlined" label={tr(TYPE_LABELS[c.type] || c.type)} />
            <Typography sx={{ fontWeight: 600, fontSize: '0.9rem' }}>{c.moduleIntitule}</Typography>
            <Typography color="text.secondary" sx={{ fontSize: '0.82rem' }}>
              {c.groupeLibelle} · {fmt(c.jour)} {c.creneau.debut}–{c.creneau.fin}
              {c.statut === 'brouillon' ? ` · ${tr('brouillon')}` : ''}
            </Typography>
          </Stack>
          <Typography sx={{ fontSize: '0.85rem', mt: 0.25 }}>{c.message}</Typography>
        </Box>
      ))}
    </Stack>
  );

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md" fullScreen={fullScreen}>
      <DialogTitle>{tr('Rapport de conflits de l’emploi du temps')}</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error">{error}</Alert>}
        {!report && !error && <Box sx={{ display: 'grid', placeItems: 'center', py: 4 }}><CircularProgress /></Box>}
        {report && (
          <Stack spacing={2.5}>
            <Alert severity={report.bloquants.length ? 'error' : 'success'}>
              {report.bloquants.length
                ? `${report.bloquants.length} ${tr('conflit(s) bloquant(s) : la publication reste impossible tant qu’ils subsistent.')}`
                : tr('Aucun conflit bloquant.')}
              {report.avertissements.length ? ` ${report.avertissements.length} ${tr('avertissement(s) à vérifier.')}` : ''}
            </Alert>
            {report.bloquants.length > 0 && (
              <Box>
                <Typography variant="h3" sx={{ mb: 1 }}>{tr('Conflits bloquants')}</Typography>
                {list(report.bloquants, 'error')}
              </Box>
            )}
            {report.avertissements.length > 0 && (
              <Box>
                <Typography variant="h3" sx={{ mb: 1 }}>{tr('Avertissements (non bloquants)')}</Typography>
                {list(report.avertissements, 'warning')}
              </Box>
            )}
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{tr('Fermer')}</Button>
        {onPublish && report?.publiable && (
          <Button variant="contained" onClick={() => { onClose(); onPublish(); }}>
            {tr('Publier')} ({report.brouillons})
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
