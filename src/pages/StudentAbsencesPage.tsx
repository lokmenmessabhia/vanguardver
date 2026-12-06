import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import LinearProgress from '@mui/material/LinearProgress';
import Snackbar from '@mui/material/Snackbar';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import DownloadIcon from '@mui/icons-material/Download';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import type { AbsenceDashboard, StudentAbsenceView } from '../../shared/types';
import { apiFetch, downloadWithAuth } from '../api';
import { PageHeader } from '../components/PageHeader';
import { StatusChip } from '../components/StatusChip';
import { WorkflowTimeline } from '../components/WorkflowTimeline';
import { ChartHeader, DonutChart, HorizontalBarChart, chartPalette } from '../components/charts';
import { useRealtimeTableSync } from '../hooks/useRealtimeTableSync';
import { formatLongDate } from '../utils/date';
import { useI18n } from '../i18n';
import { compressImage, formatBytes, isCompressibleImage } from '../utils/imageCompress';
import { JUSTIFICATION_MAX_BYTES, JUSTIFICATION_MIME_TYPES } from '../../shared/justification';

export function StudentAbsencesPage() {
  const { lang, tr } = useI18n();
  const locale = lang === 'ar' ? 'ar-DZ' : lang === 'en' ? 'en-US' : 'fr-FR';
  const [data, setData] = useState<AbsenceDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<StudentAbsenceView | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [fileNote, setFileNote] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [snackbar, setSnackbar] = useState<{ message: string; severity: 'success' | 'error' } | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      setData(await apiFetch<AbsenceDashboard>('/me/absences'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les absences.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  useRealtimeTableSync(
    ['presences', 'justificatifs', 'seances', 'modules'],
    () => {
      void load(true);
    },
  );

  function resetFile() {
    setFile(null);
    setFileNote(null);
    setFileError(null);
  }

  function closeDialog() {
    setSelected(null);
    resetFile();
  }

  async function chooseFile(picked: File | null) {
    resetFile();
    if (!picked) return;
    if (!JUSTIFICATION_MIME_TYPES.includes(picked.type)) {
      setFileError(tr('Format refusé : seuls les PDF, JPG et PNG sont acceptés.'));
      return;
    }
    let candidate = picked;
    if (isCompressibleImage(picked)) {
      setPreparing(true);
      try {
        const result = await compressImage(picked);
        candidate = result.file;
        if (result.compressed) {
          setFileNote(
            `${tr('Image compressée')} : ${formatBytes(result.originalSize, lang)} → ${formatBytes(candidate.size, lang)}`,
          );
        }
      } finally {
        setPreparing(false);
      }
    }
    if (candidate.size > JUSTIFICATION_MAX_BYTES) {
      setFileError(
        `${tr('Fichier trop volumineux')} (${formatBytes(candidate.size, lang)}). ${tr(
          picked.type === 'application/pdf'
            ? 'Le PDF doit faire 2 Mo au maximum : réduisez-le ou déposez une photo du document.'
            : 'Même compressée, l’image dépasse 2 Mo : recadrez-la et réessayez.',
        )}`,
      );
      return;
    }
    setFile(candidate);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!selected || !file) return;
    setSubmitting(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('fichier', file);
      await apiFetch(`/absences/${selected.presence.id}/justification`, {
        method: 'POST',
        body: form,
      });
      closeDialog();
      setSnackbar({ message: tr('Justificatif déposé. Le chef de département doit le valider.'), severity: 'success' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dépôt impossible.');
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <Box sx={{ display: 'grid', placeItems: 'center', py: 8 }}>
        <CircularProgress />
      </Box>
    );
  }

  if (!data) {
    return (
      <>
        <PageHeader
          title="Mes absences"
          subtitle="Taux calculés sur les séances tenues. Un justificatif accepté retire l’absence du taux injustifié."
        />
        <Alert severity="warning" sx={{ mb: 2 }}>
          {error || 'Les données d’assiduité ne sont pas disponibles pour ce compte.'}
        </Alert>
        <Alert severity="info">
          {tr('La page « Mes absences » est réservée aux étudiants. Utilisez « Justificatifs & Assiduité » pour consulter la file de validation de votre périmètre.')}
        </Alert>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Mes absences"
        subtitle="Taux calculés sur les séances tenues. Un justificatif accepté retire l’absence du taux injustifié."
      />

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {data?.summaries.some((summary) => summary.alerte) && (
        <Alert severity="error" sx={{ mb: 3 }}>
          {tr('Vous dépassez le seuil d’absences injustifiées dans au moins un module. Déposez un justificatif ou contactez votre département.')}
        </Alert>
      )}

      {(data?.summaries.length || 0) > 0 && (
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1.6fr) minmax(0, 1fr)' },
            gap: 2,
            mb: 4,
          }}
        >
          <Card>
            <CardContent>
              <ChartHeader
                title={tr('Absences injustifiées et seuil')}
                subtitle={tr('Le repère sombre indique le maximum d’absences injustifiées autorisé. Orange : maximum atteint (préavis) ; rouge : dépassé (alerte).')}
                action={
                  <Chip
                    label={`${data?.summaries.filter((summary) => summary.alerte).length || 0} ${tr('alerte(s)')}`}
                    size="small"
                    color={data?.summaries.some((summary) => summary.alerte) ? 'error' : 'success'}
                    variant="outlined"
                  />
                }
              />
              <HorizontalBarChart
                data={(data?.summaries || []).map((summary) => ({
                  label: summary.comptee === false ? `${summary.moduleIntitule} (${tr('non comptée')})` : summary.moduleIntitule,
                  value: summary.absencesInjustifiees,
                  marker: summary.comptee === false ? undefined : summary.seuil,
                  color: summary.alerte ? chartPalette.red : summary.preavis ? chartPalette.amber : chartPalette.green,
                  hint: `${summary.moduleIntitule} : ${summary.absencesInjustifiees} ${tr('absence(s) injustifiée(s)')} (${tr('seuil')} ${summary.seuil})`,
                }))}
                unit=""
                max={Math.max(6, ...(data?.summaries || []).map((s) => s.seuil + 1))}
              />
            </CardContent>
          </Card>
          <Card>
            <CardContent>
              <ChartHeader title={tr('Absences justifiées et injustifiées')} />
              <DonutChart
                segments={[
                  {
                    label: tr('Justifiées'),
                    value: (data?.summaries || []).reduce((sum, summary) => sum + summary.absencesJustifiees, 0),
                    color: chartPalette.green,
                  },
                  {
                    label: tr('Injustifiées'),
                    value: (data?.summaries || []).reduce((sum, summary) => sum + summary.absencesInjustifiees, 0),
                    color: chartPalette.red,
                  },
                ]}
                centerValue={(data?.summaries || []).reduce((sum, summary) => sum + summary.absences, 0)}
                centerLabel={tr('absences')}
              />
            </CardContent>
          </Card>
        </Box>
      )}

      <Typography variant="h2" sx={{ mb: 2 }}>
        {tr('Indicateurs par module')}
      </Typography>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))', xl: 'repeat(3, minmax(0, 1fr))' },
          gap: 2,
          mb: 4,
        }}
      >
        {(data?.summaries || []).map((summary) => (
          <Card key={summary.moduleId}>
            <CardContent>
              <Stack direction="row" justifyContent="space-between" spacing={1} alignItems="flex-start">
                <Box>
                  <Typography variant="h3">{summary.moduleIntitule}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    {summary.moduleId} · {summary.comptee === false ? tr('matière non comptée') : `${tr('maximum autorisé')} ${summary.seuil} ${tr('absences')}`}
                  </Typography>
                </Box>
                {summary.alerte ? (
                  <Chip label={tr('Seuil dépassé')} color="error" size="small" />
                ) : summary.preavis ? (
                  <Chip label={tr('Préavis')} color="warning" size="small" />
                ) : (
                  <Chip label={tr('Sous le seuil')} color="success" size="small" variant="outlined" />
                )}
              </Stack>
              <Typography sx={{ mt: 2, fontSize: '1.8rem', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                {summary.absencesInjustifiees} / {summary.seuil}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {summary.absencesInjustifiees} {tr('absence(s) injustifiée(s)')} / {summary.seancesTenues} {tr('séance(s)')}
              </Typography>
              <LinearProgress
                variant="determinate"
                value={Math.min(100, (summary.absencesInjustifiees / Math.max(1, summary.seuil)) * 100)}
                color={summary.alerte ? 'error' : summary.preavis ? 'warning' : 'success'}
                sx={{ mt: 1.5, height: 8, borderRadius: 4 }}
              />
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
                {tr('Taux global')} : {Math.round(summary.taux * 100)} % ({summary.absences} {tr('absence(s)')}, {tr('dont')}{' '}
                {summary.absencesJustifiees} {tr('justifiée(s)')})
              </Typography>
            </CardContent>
          </Card>
        ))}
        {data?.summaries.length === 0 && (
          <Alert severity="info">{tr('Aucun module associé à votre profil.')}</Alert>
        )}
      </Box>

      <Typography variant="h2" sx={{ mb: 2 }}>
        {tr('Absences enregistrées')}
      </Typography>
      <Stack spacing={1.5}>
        {(data?.absences || []).map((absence) => (
          <Card key={absence.presence.id}>
            <CardContent>
              <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} justifyContent="space-between">
                <Box>
                  <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                    <Typography variant="h3">{absence.session?.moduleIntitule || absence.presence.moduleId}</Typography>
                    <StatusChip value="absent" />
                    {absence.justification && <StatusChip value={absence.justification.statut} />}
                  </Stack>
                  <Typography color="text.secondary" sx={{ mt: 0.5 }}>
                    {absence.session ? `${new Intl.DateTimeFormat(locale, { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }).format(new Date(`${absence.session.jour}T12:00:00`))} · ${absence.session.creneau.debut} – ${absence.session.creneau.fin}` : absence.presence.seanceId}
                  </Typography>
                  {absence.justification?.statut === 'refuse' && (
                    <Typography variant="body2" color="error" sx={{ mt: 1 }}>
                      {tr('Motif du refus')} : {absence.justification.motif || tr('non précisé')}
                    </Typography>
                  )}
                </Box>
                <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                  {absence.justification?.statut === 'en_attente' && (
                    <Typography variant="body2" color="text.secondary">
                      {tr('En attente de validation')}
                    </Typography>
                  )}
                  {absence.justification && (
                    <Button
                      size="small"
                      startIcon={<DownloadIcon />}
                      onClick={() =>
                        void downloadWithAuth(
                          `/justifications/${absence.justification?.id}/file`,
                          absence.justification?.fichierNom || 'justificatif',
                        ).catch((err: Error) => setError(err.message))
                      }
                    >
                      {tr('Fichier')}
                    </Button>
                  )}
                  {(!absence.justification || absence.justification.statut === 'refuse') && (
                    <Button
                      variant="contained"
                      size="small"
                      startIcon={<UploadFileIcon />}
                      onClick={() => {
                        setSelected(absence);
                        resetFile();
                      }}
                    >
                      {tr('Déposer un justificatif')}
                    </Button>
                  )}
                </Stack>
              </Stack>
              <Box sx={{ mt: 2 }}>
                <WorkflowTimeline
                  title={tr('Workflow W2 — Suivi du justificatif')}
                  steps={[
                    {
                      label: tr('Appel enregistré (non justifiée)'),
                      status: 'done',
                      timestamp: absence.presence.horodatage,
                    },
                    {
                      label: tr('Dépôt du justificatif étudiant'),
                      status: absence.justification ? 'done' : 'current',
                      timestamp: absence.justification?.submittedAt,
                      detail: absence.justification?.fichierNom,
                    },
                    {
                      label: tr('Décision N1 & recalcul du taux'),
                      status:
                        absence.justification?.statut === 'accepte'
                          ? 'done'
                          : absence.justification?.statut === 'refuse'
                            ? 'error'
                            : absence.justification
                              ? 'current'
                              : 'upcoming',
                      timestamp: absence.justification?.decidedAt,
                      detail: absence.justification?.motif || undefined,
                    },
                  ]}
                />
              </Box>
            </CardContent>
          </Card>
        ))}
        {data?.absences.length === 0 && (
          <Alert severity="success">{tr('Aucune absence enregistrée pour le moment.')}</Alert>
        )}
      </Stack>

      <Alert severity="info" sx={{ mt: 4 }}>
        {tr('Le justificatif est stocké dans un bucket Supabase Storage privé, jamais dans un dossier public. Il est téléchargeable uniquement par vous, l’enseignant, le chef de département, le doyen ou le rectorat selon leur périmètre.')}
      </Alert>

      <Dialog open={Boolean(selected)} onClose={() => !submitting && closeDialog()} fullWidth maxWidth="sm">
        <DialogTitle>{tr('Déposer un justificatif')}</DialogTitle>
        <DialogContent>
          <Stack component="form" spacing={2} onSubmit={submit} sx={{ mt: 1 }}>
            {selected?.session && (
              <Alert severity="info">
                {selected.session.moduleIntitule} · {formatLongDate(selected.session.jour, locale)}
              </Alert>
            )}
            <Button
              variant="outlined"
              component="label"
              startIcon={preparing ? <CircularProgress size={16} /> : <UploadFileIcon />}
              disabled={preparing || submitting}
            >
              {preparing
                ? tr('Compression de l’image…')
                : file
                  ? `${file.name} · ${formatBytes(file.size, lang)}`
                  : tr('Choisir un PDF, JPG ou PNG (2 Mo max.)')}
              <input
                hidden
                type="file"
                accept="application/pdf,image/jpeg,image/png"
                onChange={(event) => {
                  const picked = event.target.files?.[0] || null;
                  event.target.value = '';
                  void chooseFile(picked);
                }}
              />
            </Button>
            {fileNote && (
              <Typography variant="caption" color="text.secondary" aria-live="polite">
                {fileNote}
              </Typography>
            )}
            {fileError && <Alert severity="warning">{fileError}</Alert>}
            <Typography variant="caption" color="text.secondary">
              {tr('Les photos sont compressées automatiquement avant l’envoi.')}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {tr('Aucun nom n’est saisi : l’identité est celle du compte Supabase connecté.')}
            </Typography>
            {error && <Alert severity="error">{error}</Alert>}
            <DialogActions sx={{ px: 0 }}>
              <Button onClick={closeDialog} disabled={submitting}>
                {tr('Annuler')}
              </Button>
              <Button type="submit" variant="contained" disabled={!file || submitting || preparing}>
                {submitting ? tr('Dépôt…') : tr('Déposer')}
              </Button>
            </DialogActions>
          </Stack>
        </DialogContent>
      </Dialog>

      <Snackbar
        open={Boolean(snackbar)}
        autoHideDuration={6000}
        onClose={() => setSnackbar(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        {snackbar ? (
          <Alert severity={snackbar.severity} onClose={() => setSnackbar(null)} variant="filled">
            {snackbar.message}
          </Alert>
        ) : undefined}
      </Snackbar>
    </>
  );
}
