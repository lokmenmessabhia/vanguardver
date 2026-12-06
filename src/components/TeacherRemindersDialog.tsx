import { useEffect, useMemo, useState, type ReactElement } from 'react';
import Accordion from '@mui/material/Accordion';
import AccordionDetails from '@mui/material/AccordionDetails';
import AccordionSummary from '@mui/material/AccordionSummary';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { alpha, useTheme } from '@mui/material/styles';
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import FolderOffOutlinedIcon from '@mui/icons-material/FolderOffOutlined';
import MarkEmailReadOutlinedIcon from '@mui/icons-material/MarkEmailReadOutlined';
import SendIcon from '@mui/icons-material/Send';
import AssignmentIndIcon from '@mui/icons-material/AssignmentInd';
import { apiFetch } from '../api';
import { useI18n } from '../i18n';
import { brand } from '../theme';
import { EmptyState } from './EmptyState';

export type ReminderKind = 'edt' | 'emd' | 'ressources';
type ReminderWeek = 'current' | 'next';

interface ReminderRecipient {
  teacherId: string;
  teacherNom: string;
  subject: string;
  heading: string;
  message: string;
  details: string[];
  actionLabel: string;
  alreadySentToday: boolean;
}

interface ReminderPreview {
  kind: ReminderKind;
  mailConfigured: boolean;
  weekStart?: string;
  recipients: ReminderRecipient[];
}

interface SendResult {
  notified: number;
  emailed: number;
  skipped: number;
  mailConfigured: boolean;
}

const KINDS: { kind: ReminderKind; label: string; title: string; hint: string; icon: ReactElement }[] = [
  {
    kind: 'edt',
    label: 'Emploi du temps',
    title: 'Envoyer l’emploi du temps aux enseignants',
    hint: 'Chaque enseignant reçoit la liste de ses séances de la semaine, avec les annulations.',
    icon: <CalendarMonthIcon fontSize="small" />,
  },
  {
    kind: 'emd',
    label: 'Surveillances d’EMD',
    title: 'Envoyer les convocations de surveillance',
    hint: 'Chaque surveillant reçoit ses surveillances d’examens publiées à venir.',
    icon: <AssignmentIndIcon fontSize="small" />,
  },
  {
    kind: 'ressources',
    label: 'Ressources manquantes',
    title: 'Relancer les enseignants sans ressources',
    hint: 'Chaque enseignant d’un module sans aucune ressource déposée reçoit un rappel.',
    icon: <FolderOffOutlinedIcon fontSize="small" />,
  },
];

function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}

/** Relance des enseignants par le chef de département : aperçu de chaque e-mail, puis envoi. */
export function TeacherRemindersDialog({
  open,
  onClose,
  onSent,
  kind: fixedKind,
  publishedMessage,
}: {
  open: boolean;
  onClose: () => void;
  onSent: (message: string) => void;
  /** Type imposé (EDT, EMD, ressources) : le sélecteur de type est masqué. */
  kind?: ReminderKind;
  /** Affiché juste après une publication : « EDT publié… », boutons « Ne pas envoyer » / « Envoyer ». */
  publishedMessage?: string | null;
}) {
  const { tr } = useI18n();
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const [chosenKind, setKind] = useState<ReminderKind>('edt');
  const kind = fixedKind || chosenKind;
  const [week, setWeek] = useState<ReminderWeek>(() => (new Date().getDay() >= 4 ? 'next' : 'current'));
  const [preview, setPreview] = useState<ReminderPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setPreview(null);
    apiFetch<ReminderPreview>(`/relances/${kind}${kind === 'edt' ? `?week=${week}` : ''}`)
      .then((data) => {
        if (cancelled) return;
        setPreview(data);
        setSelected(new Set(data.recipients.filter((r) => !r.alreadySentToday).map((r) => r.teacherId)));
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : tr('Aperçu indisponible.'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, kind, week]);

  const sendable = useMemo(
    () => (preview?.recipients || []).filter((r) => !r.alreadySentToday && selected.has(r.teacherId)),
    [preview, selected],
  );
  const selectableCount = (preview?.recipients || []).filter((r) => !r.alreadySentToday).length;

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    if (!preview) return;
    const ids = preview.recipients.filter((r) => !r.alreadySentToday).map((r) => r.teacherId);
    setSelected(sendable.length === ids.length ? new Set() : new Set(ids));
  }

  async function send() {
    if (!sendable.length) return;
    setSending(true);
    setError(null);
    try {
      const result = await apiFetch<SendResult>(`/relances/${kind}`, {
        method: 'POST',
        body: JSON.stringify({ week, teacherIds: sendable.map((r) => r.teacherId) }),
      });
      onSent(
        result.mailConfigured
          ? fill(tr('{n} enseignant(s) relancé(s), {m} e-mail(s) envoyé(s).'), { n: result.notified, m: result.emailed })
          : fill(tr('{n} enseignant(s) notifié(s) dans l’application. E-mails non configurés sur le serveur.'), { n: result.notified }),
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Envoi impossible.'));
    } finally {
      setSending(false);
    }
  }

  const current = KINDS.find((k) => k.kind === kind)!;

  return (
    <Dialog open={open} onClose={() => !sending && onClose()} fullWidth maxWidth="md" fullScreen={fullScreen} aria-labelledby="reminders-title">
      <DialogTitle id="reminders-title">
        {publishedMessage ? tr('Envoyer un e-mail aux enseignants ?') : fixedKind ? tr(current.title) : tr('Relancer les enseignants')}
      </DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          {publishedMessage && <Alert severity="success">{publishedMessage}</Alert>}
          {!fixedKind && (
          <ToggleButtonGroup
            exclusive
            value={kind}
            onChange={(_e, value: ReminderKind | null) => value && setKind(value)}
            size="small"
            aria-label={tr('Type de relance')}
            sx={{ flexWrap: 'wrap' }}
          >
            {KINDS.map((k) => (
              <ToggleButton key={k.kind} value={k.kind} sx={{ gap: 0.75, textTransform: 'none' }}>
                {k.icon}
                {tr(k.label)}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
          )}
          <Typography variant="body2" color="text.secondary">
            {tr(current.hint)}
          </Typography>

          {kind === 'edt' && (
            <ToggleButtonGroup
              exclusive
              value={week}
              onChange={(_e, value: ReminderWeek | null) => value && setWeek(value)}
              size="small"
              aria-label={tr('Semaine')}
            >
              <ToggleButton value="current" sx={{ textTransform: 'none' }}>
                {tr('Cette semaine')}
              </ToggleButton>
              <ToggleButton value="next" sx={{ textTransform: 'none' }}>
                {tr('Semaine prochaine')}
              </ToggleButton>
            </ToggleButtonGroup>
          )}

          {preview && !preview.mailConfigured && (
            <Alert severity="info">
              {tr('Les e-mails ne sont pas configurés sur le serveur (EmailJS) : seule la notification dans l’application sera envoyée.')}
            </Alert>
          )}
          {error && <Alert severity="error">{error}</Alert>}

          {loading ? (
            <Stack spacing={1} aria-busy="true">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} variant="rounded" height={56} />
              ))}
            </Stack>
          ) : preview && preview.recipients.length === 0 ? (
            <EmptyState
              compact
              icon={<MarkEmailReadOutlinedIcon />}
              title={tr('Personne à relancer')}
              description={tr('Aucun enseignant n’est concerné par cette relance pour le moment.')}
            />
          ) : preview ? (
            <Box>
              <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1 }}>
                <Typography variant="body2" fontWeight={600}>
                  {fill(tr('{n} destinataire(s)'), { n: preview.recipients.length })}
                </Typography>
                {selectableCount > 0 && (
                  <Button size="small" onClick={toggleAll}>
                    {sendable.length === selectableCount ? tr('Tout désélectionner') : tr('Tout sélectionner')}
                  </Button>
                )}
              </Stack>
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1 }}>
                {tr('Les e-mails sont envoyés en français. Dépliez une ligne pour voir le message exact.')}
              </Typography>
              {preview.recipients.map((r) => (
                <Accordion key={r.teacherId} disableGutters variant="outlined" sx={{ '&:not(:last-of-type)': { borderBottom: 0 } }}>
                  <AccordionSummary expandIcon={<ExpandMoreIcon />} sx={{ '& .MuiAccordionSummary-content': { alignItems: 'center', gap: 1, minWidth: 0 } }}>
                    <Checkbox
                      size="small"
                      checked={!r.alreadySentToday && selected.has(r.teacherId)}
                      disabled={r.alreadySentToday}
                      onClick={(e) => e.stopPropagation()}
                      onFocus={(e) => e.stopPropagation()}
                      onChange={() => toggle(r.teacherId)}
                      inputProps={{ 'aria-label': fill(tr('Relancer {name}'), { name: r.teacherNom }) }}
                    />
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography fontWeight={600} noWrap>
                        {r.teacherNom}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>
                        {r.subject}
                      </Typography>
                    </Box>
                    {r.alreadySentToday && <Chip size="small" label={tr('Déjà relancé aujourd’hui')} />}
                  </AccordionSummary>
                  <AccordionDetails>
                    <Box
                      dir="ltr"
                      lang="fr"
                      sx={{ p: 2, borderRadius: 1, backgroundColor: alpha(brand.navy, 0.03), border: '1px solid', borderColor: 'divider', textAlign: 'left' }}
                    >
                      <Typography variant="caption" color="text.secondary">
                        {r.subject}
                      </Typography>
                      <Typography fontWeight={700} sx={{ mt: 0.5 }}>
                        {r.heading}
                      </Typography>
                      <Typography variant="body2" sx={{ mt: 1 }}>
                        {fill('Bonjour {name},', { name: r.teacherNom })}
                      </Typography>
                      <Typography variant="body2" sx={{ mt: 1 }}>
                        {r.message}
                      </Typography>
                      <Box component="ul" sx={{ pl: 2.5, my: 1 }}>
                        {r.details.map((line) => (
                          <Typography component="li" variant="body2" key={line}>
                            {line}
                          </Typography>
                        ))}
                      </Box>
                      <Chip size="small" variant="outlined" label={r.actionLabel} />
                    </Box>
                  </AccordionDetails>
                </Accordion>
              ))}
            </Box>
          ) : null}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={sending}>
          {publishedMessage ? tr('Ne pas envoyer') : tr('Annuler')}
        </Button>
        <Button variant="contained" color="success" startIcon={<SendIcon />} onClick={send} disabled={!sendable.length || sending || loading}>
          {sending ? tr('Envoi…') : fill(tr('Envoyer à {n} enseignant(s)'), { n: sendable.length })}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
