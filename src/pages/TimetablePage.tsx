import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useLocation } from 'react-router-dom';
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
import MenuItem from '@mui/material/MenuItem';
import Snackbar from '@mui/material/Snackbar';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import CalendarTodayIcon from '@mui/icons-material/CalendarToday';
import CheckIcon from '@mui/icons-material/Check';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import CloseIcon from '@mui/icons-material/Close';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import PublishIcon from '@mui/icons-material/Publish';
import RuleIcon from '@mui/icons-material/Rule';
import type {
  Group,
  RattrapageRequest,
  Room,
  Session,
  SystemResilienceStatus,
  TimeSlot,
} from '../../shared/types';
import {
  buildSectionsCatalog,
} from '../../shared/timetable';
import { apiFetch, ApiError } from '../api';
import html2pdf from 'html2pdf.js';
import { useAuth } from '../auth/AuthProvider';
import { PageHeader } from '../components/PageHeader';
import { SemesterTimetable } from '../components/SemesterTimetable';
import { TimetableCalendar } from '../components/TimetableCalendar';
import { SessionDialog } from '../components/SessionDialog';
import { ConflictReportDialog } from '../components/ConflictReportDialog';
import { StatusChip } from '../components/StatusChip';
import { WorkflowTimeline } from '../components/WorkflowTimeline';
import { SEMESTER, SEMESTER_LABEL } from '../constants';
import { brand } from '../theme';
import { useRealtimeTableSync } from '../hooks/useRealtimeTableSync';
import { useSessions } from '../hooks/useSessions';
import {
  addDays,
  formatLongDate,
  isStudyDayIso,
  isoDate,
  nextStudyDayIso,
  parseIso,
  studyWeekStart,
  weekLabel,
} from '../utils/date';
import { downloadTimetableIcs } from '../utils/export';
import { useI18n } from '../i18n';
import { TeacherRemindersDialog } from '../components/TeacherRemindersDialog';
import { TimetableImportDialog } from '../components/TimetableImportDialog';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import SendIcon from '@mui/icons-material/Send';

async function buildTimetableTableHtml(
  sessions: Session[],
  heading: string,
  tr: (text: string) => string,
  locale: string,
): Promise<string> {
  const sorted = [...sessions].sort((a, b) => {
    if (a.jour !== b.jour) return a.jour.localeCompare(b.jour);
    return a.creneau.debut.localeCompare(b.creneau.debut);
  });

  const header = ['Date', 'Créneau', 'Module', 'Type', 'Section / Groupe', 'Enseignant', 'Salle', 'Statut'].map(tr);
  const rows = sorted.map((s) => [
    s.jour,
    `${s.creneau.debut} – ${s.creneau.fin}`,
    s.moduleIntitule,
    s.type,
    s.groupeLibelle,
    s.enseignantNom,
    s.salleLibelle,
    tr(
      ({
        brouillon: 'Brouillon',
        publiee: 'Publiée',
        rattrapage: 'Rattrapage',
        annulee: 'Annulée',
      } as Record<string, string>)[s.statut] || s.statut,
    ),
  ]);

  const thead = `<thead style="background:${brand.navy};"><tr>${header
    .map((h) => `<th style="padding:8px;border:1px solid #d8e1ec;color:#ffffff;font-weight:700;">${h}</th>`)
    .join('')}</tr></thead>`;
  const bodyRows = rows
    .map(
      (row, index) =>
        `<tr style="background:${index % 2 === 0 ? '#ffffff' : '#f3f6fa'}">${
          row.map((cell) => `<td style="padding:8px;border:1px solid #e2e8f0;">${cell}</td>`).join('')
        }</tr>`,
    )
    .join('');
  const tbody = `<tbody>${bodyRows}</tbody>`;
  const table = `<table border="0" style="width:100%;border-collapse:collapse;font-size:11px;">${thead}${tbody}</table>`;

  const firstJour = sorted[0]?.jour || '';
  const lastJour = sorted[sorted.length - 1]?.jour || '';
  const dateFormatter = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  const period = firstJour && lastJour
    ? `${dateFormatter.format(new Date(`${firstJour}T12:00:00`))} → ${dateFormatter.format(new Date(`${lastJour}T12:00:00`))}`
    : '';
  const title = `<div style="font-family:Arial,Helvetica,sans-serif;padding:4px 0 12px;">
    <h2 style="font-size:16px;color:${brand.navy};margin:0 0 4px;">${heading}</h2>
    <p style="font-size:11px;color:#52647a;margin:0;">${tr('Période concernée')} : ${period} · ${sorted.length} ${tr('séance(s)')}</p>
  </div>`;

  return `${title}${table}`;
}

async function downloadTimetablePdf(
  sessions: Session[],
  view: 'semaine' | 'semestre',
  tr: (text: string) => string,
  locale: string,
): Promise<void> {
  const container = document.createElement('div');
  const heading =
    view === 'semestre'
      ? `${tr('Emploi du temps')} — ${tr(SEMESTER_LABEL)}`
      : `${tr('Emploi du temps')} — ${tr('Semaine')}`;
  container.innerHTML = await buildTimetableTableHtml(sessions, heading, tr, locale);
  document.body.appendChild(container);

  try {
    await html2pdf()
      .set({
        margin: 10,
        filename:
          view === 'semestre'
            ? 'emploi-du-temps-semestre.pdf'
            : 'emploi-du-temps-semaine.pdf',
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff', logging: false },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
      })
      .from(container)
      .save();
  } finally {
    container.remove();
  }
}

export function TimetablePage() {
  const { role, delegation } = useAuth();
  const canRemind = role === 'N1' && !delegation;
  const [remindOpen, setRemindOpen] = useState(false);
  const [publishedMessage, setPublishedMessage] = useState<string | null>(null);
  const [importMode, setImportMode] = useState<'csv' | 'reconduct' | null>(null);
  const { lang, tr } = useI18n();
  const locale = lang === 'ar' ? 'ar-DZ' : lang === 'en' ? 'en-US' : 'fr-FR';
  const { sessions, loading, error, refetch } = useSessions();
  const [view, setView] = useState<'semaine' | 'semestre'>('semaine');
  const [weekStart, setWeekStart] = useState(() => studyWeekStart(new Date()));
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<Session | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Session | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [snackbar, setSnackbar] = useState<{
    message: string;
    severity: 'success' | 'error' | 'warning';
  } | null>(null);

  const [rattrapages, setRattrapages] = useState<RattrapageRequest[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [selectedSectionKey, setSelectedSectionKey] = useState<string>('all');
  const [selectedGroupId, setSelectedGroupId] = useState<string>('all');
  const [resilience, setResilience] = useState<SystemResilienceStatus>({
    r13Degraded: false,
    progresDegraded: false,
  });

  const [rattTarget, setRattTarget] = useState<Session | null>(null);
  const [rattJour, setRattJour] = useState('');
  const [rattDebut, setRattDebut] = useState('14:00');
  const [rattFin, setRattFin] = useState('15:30');
  const [rattSalle, setRattSalle] = useState('A101');
  const [rattMotif, setRattMotif] = useState('');
  const [rattSubmitting, setRattSubmitting] = useState(false);
  const [rattError, setRattError] = useState<string | null>(null);
  const [rattConflicts, setRattConflicts] = useState<{ message: string }[]>([]);

  const loadExtras = useCallback(async () => {
    try {
      const [rattList, resStatus, catalog] = await Promise.all([
        apiFetch<RattrapageRequest[]>('/rattrapages'),
        apiFetch<SystemResilienceStatus>('/mock/resilience'),
        apiFetch<{ rooms: Room[]; groups: Group[] }>('/catalog'),
      ]);
      setRattrapages(rattList);
      setResilience(resStatus);
      setRooms(catalog.rooms || []);
      setGroups(catalog.groups || []);
    } catch {
      // Keep page functional even if auxiliary data fails.
    }
  }, []);

  useEffect(() => {
    void loadExtras();
  }, [loadExtras]);

  // Lien profond /emploi-du-temps#rattrapages (cockpit « Aujourd'hui »).
  const { hash } = useLocation();
  const hasRattrapages = rattrapages.length > 0;
  useEffect(() => {
    if (hash !== '#rattrapages' || !hasRattrapages) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    document.getElementById('rattrapages')?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }, [hash, hasRattrapages]);

  useRealtimeTableSync(['seances', 'audit_logs'], () => {
    void loadExtras();
  });

  const sections = useMemo(() => buildSectionsCatalog(groups), [groups]);
  const activeSection = useMemo(
    () => sections.find((s) => s.key === selectedSectionKey) || null,
    [sections, selectedSectionKey],
  );
  const availableGroups = useMemo(
    () => (activeSection ? activeSection.groups : groups),
    [activeSection, groups],
  );

  const handleMoveSession = useCallback(
    async (session: Session, jour: string, creneau: TimeSlot) => {
      if (session.statut !== 'brouillon') {
        // Séance publiée : déplacement unitaire contrôlé, avec notification des concernés.
        const motif = window.prompt(
          tr('Déplacer cette séance publiée ? L’enseignant et les étudiants seront notifiés. Motif (facultatif) :'),
          '',
        );
        if (motif === null) return;
        try {
          const result = await apiFetch<{ notified: number; session: Session }>(`/sessions/${session.id}/move`, {
            method: 'POST',
            body: JSON.stringify({ jour, creneau: { debut: creneau.debut, fin: creneau.fin }, motif: motif || undefined }),
          });
          refetch();
          const warnings = result.session.warnings || [];
          setSnackbar({
            message: `${tr('Séance déplacée')} : ${result.notified} ${tr('personne(s) notifiée(s).')}${warnings.length ? ` ${tr('Avertissement')} : ${warnings.join(' · ')}` : ''}`,
            severity: warnings.length ? 'warning' : 'success',
          });
        } catch (err) {
          const details = err instanceof ApiError ? (err.details as { conflicts?: { message: string }[] } | undefined) : undefined;
          const first = details?.conflicts?.[0]?.message;
          setSnackbar({
            message: first || (err instanceof Error ? err.message : tr('Impossible de déplacer la séance.')),
            severity: 'error',
          });
        }
        return;
      }
      try {
        const payload = {
          moduleId: session.moduleId,
          type: session.type,
          groupeId: session.type === 'CM' ? '' : session.groupeId,
          sectionKey: session.sectionKey,
          enseignantId: session.enseignantId,
          salleCode: session.salleCode,
          jour,
          creneau: { debut: creneau.debut, fin: creneau.fin },
          semestre: session.semestre,
          scope: session.isWeekly ? 'series' : 'single',
        };
        await apiFetch(`/sessions/${session.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        refetch();
        setSnackbar({
          message: session.isWeekly
            ? 'Créneau hebdomadaire déplacé pour toute la série.'
            : 'Séance déplacée avec succès.',
          severity: 'success',
        });
      } catch (err) {
        const message =
          err instanceof ApiError
            ? err.message
            : err instanceof Error
              ? err.message
              : 'Impossible de déplacer la séance.';
        setSnackbar({ message, severity: 'error' });
      }
    },
    [refetch, tr],
  );

  const handleConfirmDeleteDraft = useCallback(
    async (scope: 'single' | 'series') => {
      if (!deleteTarget) return;
      setDeleting(true);
      try {
        const result = await apiFetch<{ deleted: number }>(
          `/sessions/${deleteTarget.id}?scope=${scope}`,
          { method: 'DELETE' },
        );
        setDeleteTarget(null);
        refetch();
        setSnackbar({
          message:
            result.deleted > 1
              ? `${result.deleted} séances en brouillon supprimées.`
              : 'Brouillon supprimé.',
          severity: 'success',
        });
      } catch (err) {
        const message =
          err instanceof ApiError
            ? err.message
            : err instanceof Error
              ? err.message
              : 'Suppression impossible.';
        setSnackbar({ message, severity: 'error' });
      } finally {
        setDeleting(false);
      }
    },
    [deleteTarget, refetch],
  );

  const regularDrafts = sessions.filter(
    (session) => session.statut === 'brouillon' && !session.replacesSeanceId,
  );
  const draftCount = regularDrafts.length;
  const draftSlotCount = useMemo(() => {
    const keys = new Set(
      regularDrafts.map((s) => (s.seriesId ? `series:${s.seriesId}` : s.id)),
    );
    return keys.size;
  }, [regularDrafts]);

  const visibleSessions = useMemo(
    () =>
      sessions.filter(
        (session) => !(session.statut === 'brouillon' && session.replacesSeanceId),
      ),
    [sessions],
  );

  const scopedSessions = useMemo(() => {
    return visibleSessions.filter((session) => {
      if (selectedSectionKey !== 'all') {
        const matchesSection =
          session.sectionKey === selectedSectionKey ||
          activeSection?.groups.some((g) => g.id === session.groupeId);
        if (!matchesSection) return false;
      }
      if (selectedGroupId !== 'all') {
        const groupObj = groups.find((g) => g.id === selectedGroupId);
        const matchesGroup = session.groupeId === selectedGroupId;
        const matchesSectionCm =
          session.type === 'CM' &&
          (session.sectionGroupIds?.includes(selectedGroupId) ||
            (groupObj && session.section === groupObj.section && session.departement === groupObj.departement));
        if (!matchesGroup && !matchesSectionCm) return false;
      }
      return true;
    });
  }, [visibleSessions, selectedSectionKey, selectedGroupId, activeSection, groups]);

  const filtered = useMemo(() => {
    if (view === 'semestre') return scopedSessions;
    const start = isoDate(weekStart);
    const end = isoDate(addDays(weekStart, 4));
    return scopedSessions.filter((session) => session.jour >= start && session.jour <= end);
  }, [scopedSessions, view, weekStart]);

  // Study days: Sunday (0) through Thursday (4) — no Friday or Saturday.
  const days = useMemo(
    () => Array.from({ length: 5 }, (_, index) => isoDate(addDays(weekStart, index))),
    [weekStart],
  );

  const w1Steps = useMemo(() => {
    const latestCreated = visibleSessions
      .map((s) => s.createdAt)
      .filter(Boolean)
      .sort()
      .pop();
    const published = visibleSessions.filter(
      (s) => s.statut === 'publiee' || s.statut === 'rattrapage',
    );
    const latestPublished = published
      .map((s) => s.publishedAt)
      .filter(Boolean)
      .sort()
      .pop();

    const step1Done = visibleSessions.length > 0;
    const step2Done = published.length > 0 && draftCount === 0;
    const step2Current = draftCount > 0;

    return [
      {
        label: 'Saisie N1 & contrôle conflits / R13',
        status: (step1Done ? 'done' : 'current') as 'done' | 'current',
        timestamp: latestCreated,
        detail: `${visibleSessions.length} séance(s) saisies`,
      },
      {
        label: 'Validation & verrouillage N1',
        status: (step2Done ? 'done' : step2Current ? 'current' : 'upcoming') as
          | 'done'
          | 'current'
          | 'upcoming',
        timestamp: latestPublished,
        detail:
          draftCount > 0
            ? `${draftSlotCount} créneau(x) en brouillon (${draftCount} séance(s))`
            : `${published.length} séance(s) publiée(s) et verrouillée(s)`,
      },
      {
        label: 'Notifications & vues personnalisées',
        status: (published.length > 0 ? 'done' : 'upcoming') as 'done' | 'upcoming',
        timestamp: latestPublished,
        detail: 'Étudiants et enseignants notifiés automatiquement',
      },
    ];
  }, [visibleSessions, draftCount, draftSlotCount]);

  async function publish() {
    setPublishing(true);
    try {
      const result = await apiFetch<{ published: number }>('/timetable/publish', {
        method: 'POST',
        body: JSON.stringify({ semestre: SEMESTER }),
      });
      const message = `${tr('EDT publié et verrouillé')} : ${result.published} ${tr('séance(s)')}.`;
      refetch();
      await loadExtras();
      if (canRemind) {
        setPublishedMessage(message);
        setRemindOpen(true);
      } else {
        setSnackbar({ message, severity: 'success' });
      }
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : tr('Publication impossible.');
      setSnackbar({ message, severity: 'error' });
    } finally {
      setPublishing(false);
    }
  }

  function openRattrapageDialog(session: Session) {
    setRattTarget(session);
    setRattJour(nextStudyDayIso(session.jour));
    setRattDebut('14:00');
    setRattFin('15:30');
    setRattSalle(session.salleCode || rooms.find((r) => r.statut === 'disponible')?.code || 'A101');
    setRattMotif('');
    setRattError(null);
    setRattConflicts([]);
  }

  const rattStudyDayInvalid = Boolean(rattJour && !isStudyDayIso(rattJour));

  async function submitRattrapage(event: FormEvent) {
    event.preventDefault();
    if (!rattTarget) return;
    if (!isStudyDayIso(rattJour)) {
      setRattError(tr('Les rattrapages doivent être programmés du dimanche au jeudi.'));
      return;
    }
    setRattSubmitting(true);
    setRattError(null);
    setRattConflicts([]);
    try {
      await apiFetch(`/sessions/${rattTarget.id}/rattrapage`, {
        method: 'POST',
        body: JSON.stringify({
          jour: rattJour,
          creneau: { debut: rattDebut, fin: rattFin },
          salleCode: rattSalle,
          motif: rattMotif,
        }),
      });
      setRattTarget(null);
      setSnackbar({
        message: tr('Demande de rattrapage transmise au chef de département (N1).'),
        severity: 'success',
      });
      await loadExtras();
    } catch (err) {
      if (err instanceof ApiError) {
        setRattError(err.message);
        const details = err.details as { conflicts?: { message: string }[] } | undefined;
        setRattConflicts(details?.conflicts || []);
      } else {
        setRattError(err instanceof Error ? err.message : tr('Proposition impossible.'));
      }
    } finally {
      setRattSubmitting(false);
    }
  }

  async function decideRatt(id: string, decision: 'confirmee' | 'refusee') {
    try {
      await apiFetch(`/rattrapages/${id}/decision`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          motif: decision === 'confirmee' ? tr('Validé par N1') : tr('Créneau refusé par N1'),
        }),
      });
      setSnackbar({
        message:
          decision === 'confirmee'
            ? tr('Rattrapage confirmé, séance publiée et utilisateurs notifiés.')
            : tr('Proposition de rattrapage refusée.'),
        severity: decision === 'confirmee' ? 'success' : 'warning',
      });
      refetch();
      await loadExtras();
    } catch (err) {
      setSnackbar({
        message: err instanceof Error ? err.message : tr('Décision impossible.'),
        severity: 'error',
      });
    }
  }

  return (
    <>
      <PageHeader
        title="Emploi du temps"
        subtitle={tr('Semestre 1 · 2026/2027 · Dimanche à jeudi · CM par section, TD et TP par groupe')}
        actions={
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap className="no-print">
            <ToggleButtonGroup
              size="small"
              exclusive
              value={view}
              onChange={(_event, value: 'semaine' | 'semestre' | null) => value && setView(value)}
            >
              <ToggleButton value="semaine">{tr('Semaine')}</ToggleButton>
              <ToggleButton value="semestre">{tr('Semestre')}</ToggleButton>
            </ToggleButtonGroup>
            <Button
              variant="outlined"
              size="small"
              startIcon={<CalendarTodayIcon />}
              onClick={() => downloadTimetableIcs(scopedSessions)}
              disabled={scopedSessions.length === 0}
            >
              {tr('Export iCal (.ics)')}
            </Button>
            <Button
              variant="outlined"
              size="small"
              startIcon={<PictureAsPdfIcon />}
              onClick={() => void downloadTimetablePdf(filtered, view, tr, locale)}
              disabled={filtered.length === 0}
            >
              {tr('Télécharger PDF')}
            </Button>
            {role === 'N1' && (
              <>
                <Button
                  variant="outlined"
                  startIcon={<AddIcon />}
                  onClick={() => {
                    setEditingSession(null);
                    setDialogOpen(true);
                  }}
                >
                  {tr('Nouvelle séance')}
                </Button>
                <Button variant="outlined" startIcon={<UploadFileIcon />} onClick={() => setImportMode('csv')}>
                  {tr('Importer CSV')}
                </Button>
                <Button variant="outlined" startIcon={<ContentCopyIcon />} onClick={() => setImportMode('reconduct')}>
                  {tr('Reconduire')}
                </Button>
                <Button variant="outlined" color="warning" startIcon={<RuleIcon />} onClick={() => setReportOpen(true)}>
                  {tr('Rapport de conflits')}
                </Button>
                {canRemind && (
                  <Button
                    variant="contained"
                    color="success"
                    startIcon={<SendIcon />}
                    onClick={() => {
                      setPublishedMessage(null);
                      setRemindOpen(true);
                    }}
                  >
                    {tr('Envoyer aux enseignants')}
                  </Button>
                )}
                <Button
                  variant="contained"
                  startIcon={<PublishIcon />}
                  onClick={() => void publish()}
                  disabled={publishing || draftCount === 0}
                >
                  {publishing
                    ? tr('Publication…')
                    : `${tr('Publier')}${draftSlotCount ? ` (${draftSlotCount})` : ''}`}
                </Button>
              </>
            )}
          </Stack>
        }
      />

      {resilience.r13Degraded && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          {tr('Mode dégradé actif : le service externe R13 Salles ne répond pas. La disponibilité est vérifiée sur le cache local avec traçabilité.')}
        </Alert>
      )}

      <Box sx={{ mb: 2 }}>
        <WorkflowTimeline title={tr('Workflow W1 — Publication et verrouillage de l’EDT')} steps={w1Steps} />
      </Box>

      {role === 'N1' && draftCount > 0 && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          {draftSlotCount} {tr('créneau(x) en brouillon')} ({draftCount} {tr('séance(s) au total')}). {tr('La publication est bloquée si un conflit subsiste.')}
        </Alert>
      )}
      {role === 'N1' && (
        <Alert severity="info" sx={{ mb: 2 }} className="no-print">
          {tr('Les séances publiées sont verrouillées : toute modification ponctuelle passe par une demande de rattrapage ou de remplacement.')}
        </Alert>
      )}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {sections.length > 0 && (
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={1.5}
          sx={{ mb: 2 }}
          className="no-print"
        >
          <TextField
            select
            size="small"
            label={tr('Filtrer par section')}
            value={selectedSectionKey}
            onChange={(e) => {
              const nextKey = e.target.value;
              setSelectedSectionKey(nextKey);
              setSelectedGroupId('all');
            }}
            sx={{ minWidth: { xs: '100%', sm: 260 } }}
          >
            <MenuItem value="all">{tr('Toutes les sections')}</MenuItem>
            {sections.map((sec) => (
              <MenuItem key={sec.key} value={sec.key}>
                {sec.label}
              </MenuItem>
            ))}
          </TextField>

          <TextField
            select
            size="small"
            label={tr('Filtrer par groupe')}
            value={selectedGroupId}
            onChange={(e) => setSelectedGroupId(e.target.value)}
            sx={{ minWidth: { xs: '100%', sm: 260 } }}
          >
            <MenuItem value="all">{tr('Tous les groupes (CM section + TD/TP)')}</MenuItem>
            {availableGroups.map((group) => (
              <MenuItem key={group.id} value={group.id}>
                {group.libelle}
              </MenuItem>
            ))}
          </TextField>
        </Stack>
      )}

      {view === 'semaine' && (
        <Stack
          direction="row"
          spacing={1}
          alignItems="center"
          useFlexGap
          flexWrap="wrap"
          sx={{ mb: 2, rowGap: 1 }}
          className="no-print"
        >
          <Button
            size="small"
            aria-label={tr('Semaine précédente')}
            startIcon={<ChevronLeftIcon />}
            onClick={() => setWeekStart((date) => addDays(date, -7))}
          >
            <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
              {tr('Précédente')}
            </Box>
          </Button>
          <Chip label={`${weekLabel(weekStart, locale)} (${tr('Dim–Jeu')})`} />
          <Button
            size="small"
            aria-label={tr('Semaine suivante')}
            endIcon={<ChevronRightIcon />}
            onClick={() => setWeekStart((date) => addDays(date, 7))}
          >
            <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
              {tr('Suivante')}
            </Box>
          </Button>
          <Box sx={{ flex: { xs: '0 0 0', sm: 1 } }} />
          <Button
            size="small"
            variant="outlined"
            onClick={() => setWeekStart(studyWeekStart(new Date()))}
            sx={{ ml: { xs: 'auto', sm: 0 } }}
          >
            {tr('Semaine actuelle')}
          </Button>
        </Stack>
      )}

      {loading ? (
        <Box sx={{ display: 'grid', placeItems: 'center', py: 8 }}>
          <CircularProgress />
        </Box>
      ) : filtered.length === 0 ? (
        <Alert severity="info">{tr('Aucune séance sur cette période.')}</Alert>
      ) : view === 'semaine' ? (
        <TimetableCalendar
          days={days}
          sessions={filtered}
          role={role || 'A1'}
          canEdit={role === 'N1'}
          onEditDraft={(session) => {
            setEditingSession(session);
            setDialogOpen(true);
          }}
          onDeleteDraft={(session) => setDeleteTarget(session)}
          onProposeRattrapage={openRattrapageDialog}
          onMoveSession={handleMoveSession}
        />
      ) : (
        <SemesterTimetable
          sessions={filtered}
          onOpenWeek={(start) => {
            setWeekStart(parseIso(start));
            setView('semaine');
          }}
        />
      )}

      {rattrapages.length > 0 && (
        <Box id="rattrapages" sx={{ mt: 4, scrollMarginTop: 80 }} className="no-print">
          <Typography variant="h2" sx={{ mb: 2 }}>
            {tr('Rattrapages et remplacements (W4)')}
          </Typography>
          <Stack spacing={2}>
            {rattrapages.map((item) => (
              <Card key={item.id}>
                <CardContent>
                  <Stack spacing={1.5}>
                    <Stack
                      direction={{ xs: 'column', md: 'row' }}
                      justifyContent="space-between"
                      spacing={1}
                      alignItems={{ xs: 'flex-start', md: 'center' }}
                    >
                      <Box>
                        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                          <Typography variant="h3">
                            {item.moduleIntitule} · {item.groupeLibelle}
                          </Typography>
                          <StatusChip
                            value={
                              item.statut === 'confirmee'
                                ? 'rattrapage'
                                : item.statut === 'refusee'
                                  ? 'refuse'
                                  : 'en_attente'
                            }
                          />
                        </Stack>
                        <Typography variant="body2" color="text.secondary">
                          {item.enseignantNom} · {tr('Créneau proposé')} : {formatLongDate(item.jour, locale)} ({item.creneau.debut}–{item.creneau.fin}) · {item.salleLibelle}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {tr('Motif')} : {item.motif}
                        </Typography>
                      </Box>
                      {role === 'N1' && item.statut === 'en_attente' && (
                        <Stack direction="row" spacing={1}>
                          <Button
                            size="small"
                            variant="contained"
                            color="success"
                            startIcon={<CheckIcon />}
                            onClick={() => void decideRatt(item.id, 'confirmee')}
                          >
                            {tr('Confirmer')}
                          </Button>
                          <Button
                            size="small"
                            variant="outlined"
                            color="error"
                            startIcon={<CloseIcon />}
                            onClick={() => void decideRatt(item.id, 'refusee')}
                          >
                            {tr('Refuser')}
                          </Button>
                        </Stack>
                      )}
                    </Stack>
                    <WorkflowTimeline
                      steps={[
                        {
                          label: tr('Absence signalée & créneau proposé'),
                          status: 'done',
                          timestamp: item.createdAt,
                        },
                        {
                          label: tr('Vérification conflits/R13 & validation N1'),
                          status:
                            item.statut === 'confirmee'
                              ? 'done'
                              : item.statut === 'refusee'
                                ? 'error'
                                : 'current',
                          timestamp: item.decidedAt,
                          detail: item.decisionMotif,
                        },
                        {
                          label: tr('Notifications & publication EDT'),
                          status: item.statut === 'confirmee' ? 'done' : 'upcoming',
                          timestamp: item.statut === 'confirmee' ? item.decidedAt : null,
                        },
                      ]}
                    />
                  </Stack>
                </CardContent>
              </Card>
            ))}
          </Stack>
        </Box>
      )}

      <SessionDialog
        open={dialogOpen}
        editingSession={editingSession}
        defaultWeekStart={isoDate(weekStart)}
        defaultSectionKey={selectedSectionKey !== 'all' ? selectedSectionKey : undefined}
        defaultGroupId={selectedGroupId !== 'all' ? selectedGroupId : undefined}
        onClose={() => {
          setDialogOpen(false);
          setEditingSession(null);
        }}
        onDeleteDraft={(session) => setDeleteTarget(session)}
        onCreated={(mode, warnings) => {
          refetch();
          setSnackbar(
            warnings?.length
              ? { message: `${tr('Enregistré avec avertissement')} : ${warnings.join(' · ')}`, severity: 'warning' }
              : {
                  message:
                    mode === 'edit'
                      ? tr('Brouillon mis à jour.')
                      : tr('Brouillon créé. Publiez l’EDT pour le rendre visible.'),
                  severity: 'success',
                },
          );
        }}
      />

      {canRemind && (
        <TeacherRemindersDialog
          open={remindOpen}
          kind="edt"
          publishedMessage={publishedMessage}
          onClose={() => setRemindOpen(false)}
          onSent={(message) => setSnackbar({ message, severity: 'success' })}
        />
      )}
      {role === 'N1' && (
        <TimetableImportDialog
          open={Boolean(importMode)}
          mode={importMode || 'csv'}
          semestre={SEMESTER}
          onClose={() => setImportMode(null)}
          onImported={() => {
            refetch();
            void loadExtras();
          }}
        />
      )}
      <ConflictReportDialog open={reportOpen} onClose={() => setReportOpen(false)} onPublish={() => void publish()} />

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>{tr('Supprimer le brouillon')}</DialogTitle>
        <DialogContent>
          {deleteTarget && (
            <Stack spacing={1.5} sx={{ mt: 0.5 }}>
              <Typography variant="body2">
                {tr('Voulez-vous supprimer le brouillon')}{' '}
                <strong>{deleteTarget.moduleIntitule}</strong> ({deleteTarget.type} ·{' '}
                {deleteTarget.groupeLibelle}) du{' '}
                <span style={{ textTransform: 'capitalize' }}>
                  {formatLongDate(deleteTarget.jour, locale)}
                </span>{' '}
                ({deleteTarget.creneau.debut}–{deleteTarget.creneau.fin}) ?
              </Typography>
              {deleteTarget.isWeekly && (
                <Alert severity="info">
                  {tr('Cette séance fait partie d’un créneau hebdomadaire du semestre. Vous pouvez supprimer toute la série ou uniquement cette date.')}
                </Alert>
              )}
            </Stack>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2, flexWrap: 'wrap', gap: 1 }}>
          <Button onClick={() => setDeleteTarget(null)} disabled={deleting}>
            {tr('Annuler')}
          </Button>
          {deleteTarget?.isWeekly ? (
            <>
              <Button
                variant="outlined"
                color="error"
                startIcon={<DeleteOutlineIcon />}
                disabled={deleting}
                onClick={() => void handleConfirmDeleteDraft('single')}
              >
                {tr('Uniquement cette date')}
              </Button>
              <Button
                variant="contained"
                color="error"
                startIcon={<DeleteOutlineIcon />}
                disabled={deleting}
                onClick={() => void handleConfirmDeleteDraft('series')}
              >
                {tr('Toute la série')}
              </Button>
            </>
          ) : (
            <Button
              variant="contained"
              color="error"
              startIcon={<DeleteOutlineIcon />}
              disabled={deleting}
              onClick={() => void handleConfirmDeleteDraft('single')}
            >
              {deleting ? tr('Suppression…') : tr('Supprimer')}
            </Button>
          )}
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(rattTarget)} onClose={() => setRattTarget(null)} fullWidth maxWidth="sm">
        <DialogTitle>{tr('Signaler une absence & proposer un rattrapage')}</DialogTitle>
        <DialogContent>
          <Stack component="form" spacing={2} onSubmit={submitRattrapage} sx={{ mt: 1 }}>
            {rattTarget && (
              <Alert severity="info">
                {tr('Séance remplacée')} : {rattTarget.moduleIntitule} ({rattTarget.groupeLibelle}) du{' '}
                {formatLongDate(rattTarget.jour, locale)}
              </Alert>
            )}
            {rattError && <Alert severity="error">{rattError}</Alert>}
            {rattStudyDayInvalid && (
              <Alert severity="warning">
                {tr('Les séances ne peuvent avoir lieu que du dimanche au jeudi (vendredi et samedi exclus).')}
              </Alert>
            )}
            {rattConflicts.length > 0 && (
              <Alert severity="warning">
                {rattConflicts.map((c, idx) => (
                  <div key={idx}>{c.message}</div>
                ))}
              </Alert>
            )}
            <TextField
              label={tr('Date de rattrapage (dimanche à jeudi)')}
              type="date"
              value={rattJour}
              onChange={(e) => setRattJour(e.target.value)}
              InputLabelProps={{ shrink: true }}
              error={rattStudyDayInvalid}
              required
              fullWidth
            />
            <Stack direction="row" spacing={2}>
              <TextField
                label={tr('Début')}
                type="time"
                value={rattDebut}
                onChange={(e) => setRattDebut(e.target.value)}
                InputLabelProps={{ shrink: true }}
                required
                fullWidth
              />
              <TextField
                label={tr('Fin')}
                type="time"
                value={rattFin}
                onChange={(e) => setRattFin(e.target.value)}
                InputLabelProps={{ shrink: true }}
                required
                fullWidth
              />
            </Stack>
            <TextField
              select
              label={tr('Salle souhaitée (vérifiée R13)')}
              value={rattSalle}
              onChange={(e) => setRattSalle(e.target.value)}
              required
              fullWidth
            >
              {rooms.map((room) => (
                <MenuItem key={room.code} value={room.code}>
                  {room.code} — {room.batiment}
                  {room.statut === 'maintenance' ? ` (${tr('maintenance')})` : ''}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label={tr('Motif d’absence / commentaire')}
              value={rattMotif}
              onChange={(e) => setRattMotif(e.target.value)}
              placeholder={tr('Ex. Mission scientifique — rattrapage proposé')}
              multiline
              minRows={2}
              required
              fullWidth
            />
            <DialogActions sx={{ px: 0 }}>
              <Button onClick={() => setRattTarget(null)} disabled={rattSubmitting}>
                {tr('Annuler')}
              </Button>
              <Button
                type="submit"
                variant="contained"
                disabled={rattSubmitting || rattStudyDayInvalid}
              >
                {rattSubmitting ? tr('Envoi…') : tr('Proposer le rattrapage')}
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
