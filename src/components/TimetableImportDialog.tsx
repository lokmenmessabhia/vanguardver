import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import LinearProgress from '@mui/material/LinearProgress';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import FileDownloadIcon from '@mui/icons-material/FileDownload';
import { apiFetch } from '../api';
import { useI18n } from '../i18n';
import { isoDate, studyWeekStart } from '../utils/date';

interface ImportLine {
  ligne: number;
  libelle: string;
  statut: 'creee' | 'conflit' | 'erreur';
  message: string;
  conflits: string[];
}
interface ImportReport {
  creees: number;
  conflits: number;
  erreurs: number;
  lignes: ImportLine[];
}

const CSV_TEMPLATE =
  'module;type;groupe;enseignant;salle;jour;debut;fin;recurrence;sous_groupe\n' +
  'M2;TD;G1;Dr. Leila Mansouri;B201;lundi;08:00;09:30;hebdomadaire;\n' +
  'M1;CM;G1;Dr. Karim Haddad;AMPHI-1;mardi;09:40;11:10;hebdomadaire;\n' +
  'M2;TP;G1;Dr. Leila Mansouri;LAB-1;mercredi;08:00;11:10;quinzaine;A\n';

/** E-14 (import CSV) et E-13 (reconduction) : les séances créées passent par tous les contrôles. */
export function TimetableImportDialog({
  open,
  mode,
  semestre,
  onClose,
  onImported,
}: {
  open: boolean;
  mode: 'csv' | 'reconduct';
  semestre: string;
  onClose: () => void;
  onImported: () => void;
}) {
  const { tr } = useI18n();
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const [file, setFile] = useState<File | null>(null);
  const [weekStart, setWeekStart] = useState(() => isoDate(studyWeekStart(new Date())));
  const [semaines, setSemaines] = useState(14);
  const [semesters, setSemesters] = useState<string[]>([]);
  const [source, setSource] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);

  useEffect(() => {
    if (!open) return;
    setReport(null);
    setError(null);
    setFile(null);
    if (mode === 'reconduct') {
      apiFetch<string[]>('/timetable/semesters')
        .then((list) => {
          const others = list.filter((s) => s !== semestre);
          setSemesters(others);
          setSource(others[others.length - 1] || '');
        })
        .catch(() => setSemesters([]));
    }
  }, [open, mode, semestre]);

  function downloadTemplate() {
    const url = URL.createObjectURL(new Blob(['﻿' + CSV_TEMPLATE], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'modele-edt.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  async function run() {
    setBusy(true);
    setError(null);
    try {
      let result: ImportReport;
      if (mode === 'csv') {
        if (!file) return;
        const form = new FormData();
        form.append('fichier', file);
        form.append('semestre', semestre);
        form.append('weekStart', weekStart);
        form.append('semaines', String(semaines));
        result = await apiFetch<ImportReport>('/timetable/import-csv', { method: 'POST', body: form });
      } else {
        result = await apiFetch<ImportReport>('/timetable/reconduct', {
          method: 'POST',
          body: JSON.stringify({ from: source, to: semestre, weekStart, semaines }),
        });
      }
      setReport(result);
      if (result.creees > 0) onImported();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Import impossible.'));
    } finally {
      setBusy(false);
    }
  }

  const canRun = mode === 'csv' ? Boolean(file) : Boolean(source);

  return (
    <Dialog open={open} onClose={() => !busy && onClose()} fullWidth maxWidth="md" fullScreen={fullScreen}>
      <DialogTitle>{mode === 'csv' ? tr('Importer un emploi du temps (CSV)') : tr('Reconduire un semestre')}</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <Typography variant="body2" color="text.secondary">
            {mode === 'csv'
              ? tr('Chaque ligne crée une séance en brouillon après les contrôles habituels (conflits, salles, R13). Les lignes en conflit sont listées et ne sont pas créées.')
              : tr('La semaine type du semestre choisi est recopiée en brouillon. Chaque séance repasse par tous les contrôles ; celles en conflit sont listées.')}
          </Typography>
          {mode === 'csv' ? (
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
              <Button variant="outlined" component="label" startIcon={<UploadFileIcon />}>
                {file ? file.name : tr('Choisir un fichier CSV')}
                <input hidden type="file" accept=".csv,text/csv" onChange={(e) => setFile(e.target.files?.[0] || null)} />
              </Button>
              <Button startIcon={<FileDownloadIcon />} onClick={downloadTemplate}>
                {tr('Télécharger le modèle')}
              </Button>
            </Stack>
          ) : (
            <TextField select label={tr('Semestre source')} value={source} onChange={(e) => setSource(e.target.value)} disabled={!semesters.length}>
              {semesters.map((s) => (
                <MenuItem key={s} value={s}>
                  {s}
                </MenuItem>
              ))}
            </TextField>
          )}
          {mode === 'reconduct' && !semesters.length && <Alert severity="info">{tr('Aucun autre semestre à reconduire.')}</Alert>}
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField
              type="date"
              label={tr('Première semaine')}
              value={weekStart}
              onChange={(e) => setWeekStart(e.target.value)}
              helperText={tr('Les jours (dimanche…jeudi) sont placés dans cette semaine.')}
              slotProps={{ inputLabel: { shrink: true } }}
            />
            <TextField
              type="number"
              label={tr('Nombre de semaines')}
              value={semaines}
              onChange={(e) => setSemaines(Math.max(1, Math.min(24, Number(e.target.value) || 1)))}
              slotProps={{ htmlInput: { min: 1, max: 24 } }}
            />
          </Stack>
          {busy && <LinearProgress />}
          {error && <Alert severity="error">{error}</Alert>}
          {report && (
            <Box>
              <Stack direction="row" spacing={1} sx={{ mb: 1.5 }} flexWrap="wrap" useFlexGap>
                <Chip color="success" label={`${report.creees} ${tr('créée(s)')}`} />
                <Chip color="warning" label={`${report.conflits} ${tr('en conflit')}`} />
                <Chip variant="outlined" label={`${report.erreurs} ${tr('erreur(s)')}`} />
              </Stack>
              <Stack spacing={1}>
                {report.lignes
                  .filter((l) => l.statut !== 'creee')
                  .map((l) => (
                    <Alert key={`${l.ligne}-${l.libelle}`} severity={l.statut === 'conflit' ? 'warning' : 'info'}>
                      <Typography variant="body2" fontWeight={600}>
                        {tr('Ligne')} {l.ligne}
                        {l.libelle ? ` — ${l.libelle}` : ''}
                      </Typography>
                      <Typography variant="body2">{l.message}</Typography>
                      {l.conflits.length > 0 && (
                        <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
                          {l.conflits.map((c) => (
                            <li key={c}>
                              <Typography variant="body2">{c}</Typography>
                            </li>
                          ))}
                        </Box>
                      )}
                    </Alert>
                  ))}
              </Stack>
            </Box>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>
          {tr('Fermer')}
        </Button>
        <Button variant="contained" onClick={() => void run()} disabled={!canRun || busy}>
          {mode === 'csv' ? tr('Importer') : tr('Reconduire')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
