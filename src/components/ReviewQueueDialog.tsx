import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import CheckIcon from '@mui/icons-material/Check';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import CloseIcon from '@mui/icons-material/Close';
import TaskAltIcon from '@mui/icons-material/TaskAlt';
import type { Justification } from '../../shared/types';
import { useI18n } from '../i18n';
import { brand } from '../theme';
import { formatLongDate } from '../utils/date';
import { FilePreview } from './FilePreview';

export type ReviewDecision = 'accepte' | 'refuse';

export interface ReviewContext {
  /** Seuil d'absences injustifiées du module (RG-12). */
  seuil?: number;
  /** Absences injustifiées de l'étudiant dans ce module, si connues. */
  absencesInjustifiees?: number;
}

const ACCEPT_TEMPLATES = ['Justificatif conforme', 'Certificat médical', 'Convocation officielle'];
const REFUSE_TEMPLATES = ['Document illisible', 'Date incompatible', 'Certificat non conforme', 'Hors délai'];

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/**
 * File de revue des justificatifs en attente : aperçu du document à gauche, contexte et décision à
 * droite. Raccourcis : ←/→ naviguer, A accepter, R refuser, Entrée confirmer (hors champ de saisie).
 */
export function ReviewQueueDialog({
  open,
  items,
  canDecide,
  onClose,
  onDecide,
  getContext,
}: {
  open: boolean;
  items: Justification[];
  canDecide: boolean;
  onClose: () => void;
  /** Doit rejeter (throw) en cas d'échec : l'élément reste alors affiché. */
  onDecide: (item: Justification, statut: ReviewDecision, motif: string) => Promise<void>;
  getContext?: (item: Justification) => ReviewContext | null;
}) {
  const { lang, tr, isRtl } = useI18n();
  const locale = lang === 'ar' ? 'ar-DZ' : lang === 'en' ? 'en-US' : 'fr-FR';
  const theme = useTheme();
  const mobile = useMediaQuery(theme.breakpoints.down('md'));
  const [index, setIndex] = useState(0);
  const [decision, setDecision] = useState<ReviewDecision | null>(null);
  const [motif, setMotif] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [announce, setAnnounce] = useState('');
  const [done, setDone] = useState(0);
  const [initialTotal, setInitialTotal] = useState(0);
  const [mobileTab, setMobileTab] = useState(0);
  const motifRef = useRef<HTMLInputElement>(null);

  // Nouvelle session de revue à chaque ouverture.
  useEffect(() => {
    if (!open) return;
    setIndex(0);
    setDone(0);
    setInitialTotal(items.length);
    setDecision(null);
    setMotif('');
    setError(null);
    setAnnounce('');
    setMobileTab(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // La liste rétrécit après chaque décision : on reste sur la même position (= dossier suivant).
  useEffect(() => {
    if (index > 0 && index >= items.length) setIndex(Math.max(0, items.length - 1));
  }, [items.length, index]);

  const current = items[Math.min(index, items.length - 1)];
  const context = current && getContext ? getContext(current) : null;
  const sameStudent = current
    ? items.filter((item) => item.etudiantId === current.etudiantId && item.id !== current.id).length
    : 0;
  const motifRequired = decision === 'refuse' && !motif.trim();

  function resetDecision() {
    setDecision(null);
    setMotif('');
    setError(null);
  }

  function go(delta: number) {
    if (!items.length) return;
    setIndex((value) => (value + delta + items.length) % items.length);
    resetDecision();
    setMobileTab(0);
  }

  function choose(next: ReviewDecision) {
    if (!canDecide) return;
    setDecision(next);
    setError(null);
    setMotif((value) => {
      const isTemplate = [...ACCEPT_TEMPLATES, ...REFUSE_TEMPLATES].some((tpl) => value === `${tr(tpl)}.`);
      if (next === 'accepte' && (!value || isTemplate)) return `${tr('Justificatif conforme')}.`;
      if (next === 'refuse' && isTemplate) return '';
      return value;
    });
  }

  async function confirm() {
    if (!current || !decision || !canDecide || submitting || motifRequired) return;
    setSubmitting(true);
    setError(null);
    try {
      await onDecide(current, decision, motif.trim());
      setDone((value) => value + 1);
      setAnnounce(
        `${tr(decision === 'accepte' ? 'Justificatif accepté' : 'Justificatif refusé')} — ${current.etudiantNom}. ${
          items.length > 1 ? tr('Dossier suivant affiché.') : ''
        }`,
      );
      resetDecision();
      setMobileTab(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Décision impossible.'));
    } finally {
      setSubmitting(false);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || isTypingTarget(event.target)) return;
    const key = event.key;
    if (key === 'ArrowRight' || key === 'ArrowLeft') {
      event.preventDefault();
      const forward = key === 'ArrowRight' ? !isRtl : isRtl;
      go(forward ? 1 : -1);
      return;
    }
    if (!canDecide || !current) return;
    if (key === 'a' || key === 'A') {
      event.preventDefault();
      choose('accepte');
    } else if (key === 'r' || key === 'R') {
      event.preventDefault();
      choose('refuse');
      // Un refus doit être motivé : on place le curseur dans le champ.
      window.setTimeout(() => motifRef.current?.focus(), 0);
    } else if (key === 'Enter' && !(event.target instanceof HTMLButtonElement)) {
      event.preventDefault();
      void confirm();
    }
  }

  const templates = decision === 'refuse' ? REFUSE_TEMPLATES : ACCEPT_TEMPLATES;
  const prevIcon = isRtl ? <ChevronRightIcon /> : <ChevronLeftIcon />;
  const nextIcon = isRtl ? <ChevronLeftIcon /> : <ChevronRightIcon />;

  const previewPane = current && (
    <FilePreview
      key={current.id}
      path={`/justifications/${current.id}/file`}
      filename={current.fichierNom}
      height={mobile ? 'calc(100vh - 300px)' : 'calc(100vh - 300px)'}
    />
  );

  const contextPane = current && (
    <Stack spacing={2}>
      <Box>
        <Typography variant="h3" sx={{ overflowWrap: 'anywhere' }}>
          {current.etudiantNom}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {current.moduleIntitule}
        </Typography>
      </Box>
      <Box component="dl" sx={{ m: 0, display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 2, rowGap: 0.75 }}>
        <Typography component="dt" variant="body2" color="text.secondary">
          {tr('Séance')}
        </Typography>
        <Typography component="dd" variant="body2" sx={{ m: 0, textTransform: 'capitalize' }}>
          {formatLongDate(current.seanceDate, locale)}
        </Typography>
        <Typography component="dt" variant="body2" color="text.secondary">
          {tr('Déposé le')}
        </Typography>
        <Typography component="dd" variant="body2" sx={{ m: 0 }}>
          {new Date(current.submittedAt).toLocaleString(locale)}
        </Typography>
        <Typography component="dt" variant="body2" color="text.secondary">
          {tr('Fichier')}
        </Typography>
        <Typography component="dd" variant="body2" sx={{ m: 0, overflowWrap: 'anywhere' }}>
          {current.fichierNom}
        </Typography>
        {context?.seuil !== undefined && (
          <>
            <Typography component="dt" variant="body2" color="text.secondary">
              {tr('Seuil du module')}
            </Typography>
            <Typography component="dd" variant="body2" sx={{ m: 0 }}>
              {context.absencesInjustifiees !== undefined
                ? `${context.absencesInjustifiees} ${tr('absence(s) injustifiée(s)')} / ${context.seuil}`
                : `${context.seuil} ${tr('absences injustifiées')}`}
            </Typography>
          </>
        )}
      </Box>
      {context?.absencesInjustifiees !== undefined && context.seuil !== undefined && context.absencesInjustifiees > context.seuil && (
        <Alert severity="warning">{tr('Étudiant au-delà du seuil : la décision peut lever ou maintenir une exclusion.')}</Alert>
      )}
      {sameStudent > 0 && (
        <Typography variant="body2" color="text.secondary">
          {sameStudent} {tr('autre(s) justificatif(s) en attente pour cet étudiant.')}
        </Typography>
      )}

      <Divider />

      {!canDecide && (
        <Alert severity="info">{tr('Lecture seule : seul le chef de département accepte ou refuse les justificatifs.')}</Alert>
      )}

      <Box>
        <Typography variant="overline" color="text.secondary" component="p">
          {tr('Décision')}
        </Typography>
        <ToggleButtonGroup
          exclusive
          fullWidth
          value={decision}
          onChange={(_e, next: ReviewDecision | null) => next && choose(next)}
          aria-label={tr('Décision')}
          disabled={!canDecide || submitting}
        >
          <ToggleButton
            value="accepte"
            sx={{ gap: 0.75, '&.Mui-selected': { backgroundColor: brand.greenSoft, color: brand.greenDark, borderColor: brand.green } }}
          >
            <CheckIcon fontSize="small" /> {tr('Accepter')}
            <Box component="kbd" sx={{ fontSize: '0.7rem', opacity: 0.7 }}>
              A
            </Box>
          </ToggleButton>
          <ToggleButton
            value="refuse"
            sx={{ gap: 0.75, '&.Mui-selected': { backgroundColor: brand.dangerSoft, color: brand.danger, borderColor: brand.danger } }}
          >
            <CloseIcon fontSize="small" /> {tr('Refuser')}
            <Box component="kbd" sx={{ fontSize: '0.7rem', opacity: 0.7 }}>
              R
            </Box>
          </ToggleButton>
        </ToggleButtonGroup>
      </Box>

      {decision && (
        <Stack spacing={1}>
          <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
            {templates.map((tpl) => (
              <Chip
                key={tpl}
                label={tr(tpl)}
                size="small"
                variant="outlined"
                clickable
                onClick={() => setMotif(`${tr(tpl)}.`)}
                disabled={submitting}
              />
            ))}
          </Stack>
          <TextField
            inputRef={motifRef}
            label={tr('Motif')}
            value={motif}
            onChange={(e) => setMotif(e.target.value)}
            multiline
            minRows={2}
            required={decision === 'refuse'}
            error={motifRequired}
            helperText={motifRequired ? tr('Un motif est requis pour un refus.') : tr('Le motif est communiqué à l’étudiant.')}
            disabled={submitting}
          />
        </Stack>
      )}

      {error && <Alert severity="error">{error}</Alert>}

      <Button
        variant="contained"
        color={decision === 'refuse' ? 'error' : 'secondary'}
        disabled={!canDecide || !decision || submitting || motifRequired}
        onClick={() => void confirm()}
        startIcon={submitting ? <CircularProgress size={16} color="inherit" /> : undefined}
      >
        {decision === 'refuse' ? tr('Confirmer le refus') : decision === 'accepte' ? tr('Confirmer l’acceptation') : tr('Choisir une décision')}
      </Button>
    </Stack>
  );

  const finished = items.length === 0;

  return (
    <Dialog
      open={open}
      onClose={() => !submitting && onClose()}
      fullWidth
      maxWidth="lg"
      fullScreen={mobile}
      aria-labelledby="review-title"
      slotProps={{ paper: { onKeyDown } }}
    >
      <DialogTitle id="review-title" sx={{ pr: 7 }}>
        {tr('Revue rapide des justificatifs')}
        {!finished && (
          <Typography variant="body2" color="text.secondary" component="span" sx={{ display: 'block' }}>
            {tr('Dossier')} {Math.min(index, items.length - 1) + 1} / {items.length}
            {done > 0 ? ` · ${done} ${tr('traité(s)')}` : ''}
          </Typography>
        )}
        <IconButton
          onClick={onClose}
          disabled={submitting}
          aria-label={tr('Fermer')}
          sx={{ position: 'absolute', insetInlineEnd: 12, top: 12 }}
        >
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      {initialTotal > 0 && (
        <LinearProgress
          variant="determinate"
          value={Math.min(100, (done / initialTotal) * 100)}
          sx={{ borderRadius: 0, height: 3 }}
          aria-label={`${done} / ${initialTotal}`}
        />
      )}
      <Box role="status" aria-live="polite" sx={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
        {announce}
      </Box>

      <DialogContent dividers sx={{ p: { xs: 1.5, md: 2.5 } }}>
        {finished ? (
          <Stack spacing={1.5} alignItems="center" sx={{ py: 6, textAlign: 'center' }}>
            <TaskAltIcon sx={{ fontSize: 48, color: brand.green }} aria-hidden />
            <Typography variant="h2" component="p">
              {tr('Tous les justificatifs ont été traités')}
            </Typography>
            <Typography color="text.secondary">
              {done > 0 ? `${done} ${tr('décision(s) enregistrée(s) et étudiants notifiés.')}` : tr('Aucun justificatif en attente.')}
            </Typography>
            <Button variant="contained" onClick={onClose}>
              {tr('Fermer')}
            </Button>
          </Stack>
        ) : mobile ? (
          <>
            <Tabs value={mobileTab} onChange={(_e, value: number) => setMobileTab(value)} variant="fullWidth" sx={{ mb: 1.5 }}>
              <Tab label={tr('Document')} />
              <Tab label={tr('Contexte')} />
            </Tabs>
            {mobileTab === 0 ? previewPane : contextPane}
          </>
        ) : (
          <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 3fr) minmax(0, 2fr)', gap: 3, alignItems: 'start' }}>
            <Box sx={{ minWidth: 0 }}>{previewPane}</Box>
            <Box sx={{ minWidth: 0 }}>{contextPane}</Box>
          </Box>
        )}
      </DialogContent>

      {!finished && (
        <DialogActions sx={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 1, px: 2 }}>
          <Typography variant="caption" color="text.secondary" sx={{ display: { xs: 'none', md: 'block' } }}>
            {canDecide
              ? tr('Raccourcis : ← → naviguer · A accepter · R refuser · Entrée confirmer')
              : tr('Raccourcis : ← → naviguer')}
          </Typography>
          <Stack direction="row" spacing={1}>
            <Button startIcon={prevIcon} onClick={() => go(-1)} disabled={items.length < 2 || submitting}>
              {tr('Précédent')}
            </Button>
            <Button endIcon={nextIcon} onClick={() => go(1)} disabled={items.length < 2 || submitting}>
              {tr('Suivant')}
            </Button>
          </Stack>
        </DialogActions>
      )}
    </Dialog>
  );
}
