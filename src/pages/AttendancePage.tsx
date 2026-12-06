import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import Snackbar from '@mui/material/Snackbar';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import FileDownloadIcon from '@mui/icons-material/FileDownload';
import FileUploadIcon from '@mui/icons-material/FileUpload';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import LockIcon from '@mui/icons-material/Lock';
import QrCode2Icon from '@mui/icons-material/QrCode2';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import TaskAltIcon from '@mui/icons-material/TaskAlt';
import { Link as RouterLink, useParams } from 'react-router-dom';
import type { Group, Presence, PresenceStatus, PresenceValidation, Session } from '../../shared/types';
import { apiFetch, downloadWithAuth } from '../api';
import { useAuth } from '../auth/AuthProvider';
import { PageHeader } from '../components/PageHeader';
import { StatusChip } from '../components/StatusChip';
import { ChartHeader, DonutChart } from '../components/charts';
import { brand } from '../theme';
import { usePresences } from '../hooks/usePresences';
import { useRealtimeTableSync } from '../hooks/useRealtimeTableSync';
import { formatLongDate } from '../utils/date';
import { useI18n } from '../i18n';
import { createOfficialPdf, drawTable, pdfText } from '../utils/pdf';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';

interface RosterResponse {
  session: Session;
  group: Group;
  students: { id: string; nom: string; presence: Presence | null }[];
}

interface QrData {
  token: string;
  expiresAt: string;
  scanUrl: string;
  dataUrl: string;
  ttlSeconds: number;
  windowMinutes: number;
}

export function AttendancePage() {
  const { id } = useParams<{ id: string }>();
  const { role, user } = useAuth();
  const { lang, tr } = useI18n();
  const locale = lang === 'ar' ? 'ar-DZ' : lang === 'en' ? 'en-US' : 'fr-FR';
  const [roster, setRoster] = useState<RosterResponse | null>(null);
  const [statuses, setStatuses] = useState<Record<string, PresenceStatus>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [closing, setClosing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [snackbar, setSnackbar] = useState<{ message: string; severity: 'success' | 'error' | 'warning' } | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [qr, setQr] = useState<QrData | null>(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrError, setQrError] = useState<string | null>(null);
  const [validatingId, setValidatingId] = useState<string | null>(null);

  const prevPresenceSigRef = useRef<Record<string, string>>({});

  const load = useCallback(async (silent = false) => {
    if (!id) return;
    if (!silent) setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<RosterResponse>(`/sessions/${id}/roster`);
      setRoster(data);
      if (!silent) {
        const next: Record<string, PresenceStatus> = {};
        const sigs: Record<string, string> = {};
        for (const student of data.students) {
          next[student.id] = student.presence?.statut || 'present';
          if (student.presence) {
            sigs[student.id] = `${student.presence.statut}:${student.presence.horodatage}:${student.presence.validation || ''}`;
          }
        }
        prevPresenceSigRef.current = sigs;
        setStatuses(next);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Impossible de charger la liste d’appel.'));
    } finally {
      if (!silent) setLoading(false);
    }
  }, [id, tr]);

  useEffect(() => {
    void load(false);
  }, [load]);

  const { presences } = usePresences(id);

  useEffect(() => {
    if (!presences.length) return;
    const prevSigs = prevPresenceSigRef.current;
    const updates: Record<string, PresenceStatus> = {};
    for (const p of presences) {
      const sig = `${p.statut}:${p.horodatage}:${p.validation || ''}`;
      if (prevSigs[p.etudiantId] !== sig) {
        prevSigs[p.etudiantId] = sig;
        updates[p.etudiantId] = p.statut;
      }
    }
    if (Object.keys(updates).length > 0) {
      setStatuses((current) => ({ ...current, ...updates }));
    }
  }, [presences]);

  useRealtimeTableSync(
    ['seances', 'groupe_etudiants'],
    () => {
      void load(true);
    },
    Boolean(id),
  );
  const rosterStudentIds = useMemo(
    () => new Set((roster?.students || []).map((student) => student.id)),
    [roster],
  );
  const savedAbsences = presences.filter(
    (presence) => presence.statut === 'absent' && rosterStudentIds.has(presence.etudiantId),
  ).length;
  const canRecord = role === 'A2' && roster?.session.enseignantId === user?.uid;
  const pendingScans = presences.filter(
    (presence) =>
      presence.mode === 'qr' &&
      presence.validation === 'en_attente' &&
      rosterStudentIds.has(presence.etudiantId),
  );

  const loadQr = useCallback(async () => {
    if (!id) return;
    setQrLoading(true);
    setQrError(null);
    try {
      setQr(await apiFetch<QrData>(`/sessions/${id}/qr/token`));
    } catch (err) {
      setQrError(err instanceof Error ? err.message : tr('QR indisponible.'));
    } finally {
      setQrLoading(false);
    }
  }, [id, tr]);

  useEffect(() => {
    if (!qrOpen) return;
    void loadQr();
    const timer = window.setInterval(() => void loadQr(), 25_000);
    return () => window.clearInterval(timer);
  }, [qrOpen, loadQr]);

  const filtered = useMemo(() => {
    if (!roster) return [];
    const needle = search.trim().toLowerCase();
    if (!needle) return roster.students;
    return roster.students.filter((student) => student.nom.toLowerCase().includes(needle));
  }, [roster, search]);

  const localAbsences = Object.entries(statuses).filter(
    ([id, status]) => rosterStudentIds.has(id) && status === 'absent',
  ).length;
  const localPresents = Object.entries(statuses).filter(
    ([id, status]) => rosterStudentIds.has(id) && status === 'present',
  ).length;

  // Feuille Excel : Prénom, Nom, Présence (oui/non) — téléchargement puis import.
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importing, setImporting] = useState(false);

  async function downloadSheet() {
    if (!id || !roster) return;
    try {
      await downloadWithAuth(`/sessions/${id}/attendance-sheet`, `appel-${roster.session.moduleIntitule}-${roster.session.jour}.xlsx`);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Téléchargement impossible.'));
    }
  }

  // P-09 : liste d'appel imprimable, en secours (inscrits de la séance datée, cases à cocher et signature).
  async function downloadRollCallPdf() {
    if (!roster) return;
    const s = roster.session;
    try {
      const { pdf, y, margin, width } = await createOfficialPdf({
        code: 'P-09',
        title: `Liste d’appel — ${s.moduleIntitule} (${s.type})`,
        subtitle: `${s.jour} | ${s.creneau.debut}-${s.creneau.fin} | ${s.groupeLibelle || s.groupeId} | salle ${s.salleCode} | ${s.enseignantNom}`,
      });
      const students = [...roster.students].sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
      const usable = width - margin * 2;
      let end = drawTable(pdf, {
        x: margin,
        y,
        widths: [10, usable - 10 - 22 - 22 - 40, 22, 22, 40],
        header: ['N°', 'Étudiant', 'Présent', 'Absent', 'Signature'],
        rows: students.map((st, i) => [String(i + 1), st.nom, '[  ]', '[  ]', '']),
        fontSize: 9,
      });
      if (end > pdf.internal.pageSize.getHeight() - 40) {
        pdf.addPage();
        end = 20;
      }
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9);
      pdf.text(pdfText(`Inscrits : ${students.length}    Présents : ______    Absents : ______`), margin, end + 10);
      pdf.text(pdfText('Signature de l’enseignant :'), margin, end + 22);
      pdf.text(pdfText('Les présences doivent être saisies dans R2 Pédagogie (import de la feuille ou appel web).'), margin, end + 34);
      pdf.save(`P-09_appel_${s.moduleIntitule.replace(/\s+/g, '_')}_${s.jour}.pdf`);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Téléchargement impossible.'));
    }
  }

  async function importSheet(file: File) {
    if (!id) return;
    setImporting(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('fichier', file);
      const result = await apiFetch<{ saved: number; ignored: { ligne: number; raison: string }[] }>(`/sessions/${id}/attendance-sheet`, {
        method: 'POST',
        body: form,
      });
      const ignored = result.ignored.length
        ? ` ${result.ignored.length} ${tr('ligne(s) ignorée(s)')} : ${result.ignored.slice(0, 3).map((i) => `${tr('ligne')} ${i.ligne} (${i.raison})`).join(' ; ')}`
        : '';
      setSnackbar({ message: `${tr('Feuille importée')} : ${result.saved} ${tr('présence(s) enregistrée(s).')}${ignored}`, severity: ignored ? 'warning' : 'success' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Import impossible.'));
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function save() {
    if (!id || !roster) return;
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/sessions/${id}/attendance`, {
        method: 'POST',
        body: JSON.stringify({
          records: roster.students.map((student) => ({
            etudiantId: student.id,
            statut: statuses[student.id] || 'present',
          })),
        }),
      });
      setSnackbar({ message: tr('Appel enregistré. Vous pouvez encore corriger avant clôture.'), severity: 'success' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Enregistrement impossible.'));
    } finally {
      setSaving(false);
    }
  }

  async function close() {
    if (!roster || !id) return;
    if (pendingScans.length > 0) {
      setError(tr('Validez ou refusez les scans QR en attente avant de clôturer l’appel.'));
      return;
    }
    if (!window.confirm(tr('Clôturer l’appel ? Les étudiants non pointés seront marqués absents et les seuils seront recalculés.'))) {
      return;
    }
    setClosing(true);
    setError(null);
    try {
      const result = await apiFetch<{ absent: number }>(`/sessions/${id}/close`, { method: 'POST' });
      setSnackbar({
        message: `${tr('Appel clôturé')} : ${result.absent} ${tr('absence(s) enregistrée(s) et seuils vérifiés')}.`,
        severity: 'success',
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Clôture impossible.'));
    } finally {
      setClosing(false);
    }
  }

  async function validateScan(etudiantId: string, decision: Extract<PresenceValidation, 'validee' | 'refusee'>) {
    if (!id) return;
    setValidatingId(etudiantId);
    setError(null);
    try {
      await apiFetch(`/sessions/${id}/qr/validate`, {
        method: 'POST',
        body: JSON.stringify({ etudiantId, decision }),
      });
      setSnackbar({
        message: tr(decision === 'validee' ? 'Présence QR validée.' : 'Présence QR refusée.'),
        severity: decision === 'validee' ? 'success' : 'warning',
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Validation impossible.'));
    } finally {
      setValidatingId(null);
    }
  }

  async function copyScanUrl() {
    if (!qr?.scanUrl) return;
    try {
      await navigator.clipboard.writeText(qr.scanUrl);
      setSnackbar({ message: tr('Lien de scan copié.'), severity: 'success' });
    } catch {
      setSnackbar({ message: tr('Copie impossible : sélectionnez le lien manuellement.'), severity: 'warning' });
    }
  }

  if (loading) {
    return (
      <Box sx={{ display: 'grid', placeItems: 'center', py: 8 }}>
        <CircularProgress />
      </Box>
    );
  }

  if (!roster) {
    return <Alert severity="error">{tr(error || 'Séance introuvable.')}</Alert>;
  }

  const session = roster.session;

  return (
    <>
      <PageHeader
        title="Liste d’appel"
        subtitle={`${session.moduleIntitule} · ${roster.group.libelle} · ${formatLongDate(session.jour, locale)}`}
        actions={
          <Button component={RouterLink} to="/emploi-du-temps" startIcon={<ArrowBackIcon />}>
            {tr('Retour à l’EDT')}
          </Button>
        }
      />

      <Card sx={{ mb: 2 }}>
        <CardContent>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} justifyContent="space-between">
            <Box>
              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                <Typography variant="h3">{session.moduleIntitule}</Typography>
                <StatusChip value={session.statut} />
                <Chip label={session.type} size="small" variant="outlined" />
              </Stack>
              <Typography color="text.secondary" sx={{ mt: 0.5 }}>
                {session.enseignantNom} · {session.salleLibelle} · {session.creneau.debut} – {session.creneau.fin}
              </Typography>
            </Box>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              <Chip label={`${localPresents} ${tr('présent(s)')}`} color="success" variant="outlined" />
              <Chip label={`${localAbsences} ${tr('absent(s)')}`} color="error" variant="outlined" />
              <Chip label={`${savedAbsences} ${tr('absence(s) enregistrée(s)')}`} variant="outlined" />
            </Stack>
          </Stack>
          {session.appelClosAt && (
            <Alert severity="success" icon={<LockIcon />} sx={{ mt: 2 }}>
              {tr('Appel clôturé le')} {new Date(session.appelClosAt).toLocaleString(locale)}. {tr('Les seuils ont été vérifiés.')}
            </Alert>
          )}
        </CardContent>
      </Card>

      {!canRecord && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          {tr('Vous consultez cette liste en lecture seule. Seul l’enseignant titulaire peut modifier l’appel.')}
        </Alert>
      )}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1fr) 340px' }, gap: 2, alignItems: 'start' }}>
        <Card>
          <CardContent>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} justifyContent="space-between" sx={{ mb: 2 }}>
              <TextField
                size="small"
                label={tr('Rechercher un étudiant')}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                fullWidth
              />
              <Stack direction="row" spacing={1}>
                <Button
                  variant="outlined"
                  onClick={() => {
                    const next: Record<string, PresenceStatus> = {};
                    for (const student of roster.students) next[student.id] = 'present';
                    setStatuses(next);
                  }}
                  disabled={!canRecord || Boolean(session.appelClosAt)}
                >
                  {tr('Tous présents')}
                </Button>
              </Stack>
            </Stack>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mb: 2 }}>
              <Button variant="outlined" startIcon={<PictureAsPdfIcon />} onClick={() => void downloadRollCallPdf()}>
                {tr('Liste d’appel imprimable (PDF)')}
              </Button>
              <Button variant="outlined" startIcon={<FileDownloadIcon />} onClick={() => void downloadSheet()}>
                {tr('Télécharger la feuille Excel')}
              </Button>
              <Button
                variant="outlined"
                startIcon={<FileUploadIcon />}
                onClick={() => fileInputRef.current?.click()}
                disabled={!canRecord || Boolean(session.appelClosAt) || importing}
              >
                {importing ? tr('Import…') : tr('Importer la feuille remplie')}
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                hidden
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void importSheet(file);
                }}
              />
            </Stack>

            <Stack spacing={1}>
              {filtered.map((student) => (
                <Stack
                  key={student.id}
                  direction={{ xs: 'column', sm: 'row' }}
                  spacing={1}
                  alignItems={{ xs: 'stretch', sm: 'center' }}
                  justifyContent="space-between"
                  sx={{ p: 1.25, border: '1px solid', borderColor: 'divider', borderRadius: 2 }}
                >
                  <Box>
                    <Typography fontWeight={600}>{student.nom}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {student.id}
                    </Typography>
                  </Box>
                  <ToggleButtonGroup
                    size="small"
                    exclusive
                    value={statuses[student.id] || 'present'}
                    onChange={(_event, value: PresenceStatus | null) => {
                      if (!value || !canRecord || session.appelClosAt) return;
                      setStatuses((current) => ({ ...current, [student.id]: value }));
                    }}
                  >
                    <ToggleButton value="present" color="success" disabled={!canRecord || Boolean(session.appelClosAt)}>
                      {tr('Présent')}
                    </ToggleButton>
                    <ToggleButton value="absent" color="error" disabled={!canRecord || Boolean(session.appelClosAt)}>
                      {tr('Absent')}
                    </ToggleButton>
                  </ToggleButtonGroup>
                </Stack>
              ))}
              {filtered.length === 0 && (
                <Typography color="text.secondary">{tr('Aucun étudiant ne correspond à la recherche.')}</Typography>
              )}
            </Stack>

            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mt: 3 }}>
              <Button
                variant="contained"
                startIcon={<CheckCircleIcon />}
                onClick={() => void save()}
                disabled={!canRecord || saving || closing || Boolean(session.appelClosAt)}
              >
                {saving ? tr('Enregistrement…') : tr('Enregistrer l’appel')}
              </Button>
              <Button
                variant="outlined"
                color="warning"
                onClick={() => void close()}
                disabled={!canRecord || saving || closing || Boolean(session.appelClosAt)}
              >
                {closing ? tr('Clôture…') : tr('Clôturer et marquer les non pointés absents')}
              </Button>
            </Stack>
          </CardContent>
        </Card>

        <Stack spacing={2}>
          <Card>
            <CardContent>
              <ChartHeader
                title={tr('Participation')}
                subtitle={`${localPresents} présent(s) · ${localAbsences} absent(s)`}
              />
              <DonutChart
                segments={[
                  { label: tr('Présents'), value: localPresents, color: brand.green },
                  { label: tr('Absents'), value: localAbsences, color: brand.red },
                ]}
                size={138}
                thickness={15}
                centerValue={localPresents + localAbsences}
                centerLabel={tr('étudiants')}
              />
            </CardContent>
          </Card>
          {pendingScans.length > 0 && (
            <Card sx={{ borderColor: 'warning.main' }}>
              <CardContent>
                <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
                  <TaskAltIcon color="warning" />
                  <Typography variant="h3">{tr('Scans QR à valider')} ({pendingScans.length})</Typography>
                </Stack>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                  {tr('L’enseignant valide chaque demande. La clôture est bloquée tant qu’il en reste.')}
                </Typography>
                <Stack spacing={1.5}>
                  {pendingScans.map((presence) => (
                    <Box key={presence.id} sx={{ p: 1.25, border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
                      <Typography fontWeight={700}>{presence.etudiantNom}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        {tr('Scan à')} {new Date(presence.horodatage).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}
                      </Typography>
                      <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
                        <Button
                          size="small"
                          variant="contained"
                          color="success"
                          onClick={() => void validateScan(presence.etudiantId, 'validee')}
                          disabled={validatingId === presence.etudiantId}
                        >
                          {tr('Valider')}
                        </Button>
                        <Button
                          size="small"
                          variant="outlined"
                          color="error"
                          onClick={() => void validateScan(presence.etudiantId, 'refusee')}
                          disabled={validatingId === presence.etudiantId}
                        >
                          {tr('Refuser')}
                        </Button>
                      </Stack>
                    </Box>
                  ))}
                </Stack>
              </CardContent>
            </Card>
          )}
          <Card>
            <CardContent>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
                <QrCode2Icon color="primary" />
                <Typography variant="h3">{tr('Appel QR')}</Typography>
              </Stack>
              <Typography variant="body2" color="text.secondary">
                {tr('Le QR tourne toutes les 90 secondes. L’étudiant scanne avec son propre compte, puis vous validez sa demande. Seuls les étudiants inscrits au groupe de cette séance peuvent envoyer une demande. Le contrôle de la fenêtre horaire est activable côté serveur avec')} <code>QR_ENFORCE_WINDOW=true</code>.
              </Typography>
              <Button
                variant="outlined"
                sx={{ mt: 2 }}
                fullWidth
                onClick={() => {
                  setQr(null);
                  setQrError(null);
                  setQrOpen(true);
                }}
                disabled={
                  !canRecord || session.statut === 'annulee' || Boolean(session.appelClosAt)
                }
              >
                {tr('Afficher le QR de la séance')}
              </Button>
              {session.statut === 'annulee' && (
                <Alert severity="warning" sx={{ mt: 1 }}>
                  {tr('Cette séance est annulée. Affichez le QR depuis la séance de rattrapage correspondante dans l’emploi du temps.')}
                </Alert>
              )}
              {!canRecord && session.statut !== 'annulee' && (
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
                  {tr('Lecture seule : seul l’enseignant titulaire peut ouvrir le QR.')}
                </Typography>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardContent>
              <Typography variant="h3" gutterBottom>
                {tr('Règles appliquées')}
              </Typography>
              <Stack component="ul" spacing={1} sx={{ pl: 2, m: 0 }}>
                <Typography component="li" variant="body2">
                  {tr('Identité dérivée du jeton Supabase, jamais d’un nom saisi.')}
                </Typography>
                <Typography component="li" variant="body2">
                  {tr('Un document de présence déterministe par séance et par étudiant.')}
                </Typography>
                <Typography component="li" variant="body2">
                  {tr('Un scan est refusé si l’étudiant n’appartient pas exactement au groupe de la séance, y compris pour un CM.')}
                </Typography>
                <Typography component="li" variant="body2">
                  {tr('Scan QR = demande en attente, puis validation enseignant obligatoire.')}
                </Typography>
                <Typography component="li" variant="body2">
                  {tr('Les non pointés deviennent absents à la clôture.')}
                </Typography>
                <Typography component="li" variant="body2">
                  {tr('Le taux d’absence injustifiée déclenche l’alerte de seuil.')}
                </Typography>
              </Stack>
            </CardContent>
          </Card>
        </Stack>
      </Box>

      <Dialog open={qrOpen} onClose={() => setQrOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>{tr('QR de présence')} — {session.moduleIntitule}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }} alignItems="stretch">
            {qrLoading && !qr && (
              <Box sx={{ display: 'grid', placeItems: 'center', py: 4 }}>
                <CircularProgress />
              </Box>
            )}
            {qrError && <Alert severity="error">{qrError}</Alert>}
            {qr && (
              <>
                <Box
                  component="img"
                  src={qr.dataUrl}
                  alt={tr('QR code de présence de la séance')}
                  sx={{ width: '100%', maxWidth: 340, mx: 'auto', display: 'block', borderRadius: 2 }}
                />
                <Alert severity="info">
                  {tr('Les étudiants scannent ce QR avec leur propre compte. La présence n’est comptée qu’après votre validation ci-contre. Le jeton est renouvelé automatiquement et expire à')} {new Date(qr.expiresAt).toLocaleTimeString(locale)}.
                </Alert>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                  <TextField
                    size="small"
                    label={tr('Lien de scan (démo / téléphone)')}
                    value={qr.scanUrl}
                    fullWidth
                    InputProps={{ readOnly: true }}
                  />
                  <Button variant="outlined" startIcon={<ContentCopyIcon />} onClick={() => void copyScanUrl()}>
                    {tr('Copier')}
                  </Button>
                </Stack>
                <Typography variant="caption" color="text.secondary">
                  {tr('Le lien de scan utilise automatiquement l’adresse IPv4 locale du serveur (téléphone sur le même réseau Wi-Fi). En cas de plusieurs cartes réseau, forcez l’adresse avec')} <code>APP_PUBLIC_URL</code>.
                </Typography>
              </>
            )}
            <Alert severity="warning">
              {tr('Un scan partagé ne suffit pas : chaque demande reste en attente et doit être validée ou refusée par l’enseignant. La clôture est bloquée tant qu’il reste des demandes.')}
            </Alert>
          </Stack>
        </DialogContent>
        <DialogActions>
          {qrError && (
            <Button onClick={() => void loadQr()} disabled={qrLoading}>
              {tr('Réessayer')}
            </Button>
          )}
          <Button onClick={() => setQrOpen(false)}>{tr('Fermer')}</Button>
        </DialogActions>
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
