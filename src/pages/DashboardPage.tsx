import { useMemo, useState, type ReactNode } from 'react';
import Accordion from '@mui/material/Accordion';
import AccordionDetails from '@mui/material/AccordionDetails';
import AccordionSummary from '@mui/material/AccordionSummary';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import LinearProgress from '@mui/material/LinearProgress';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import EventBusyIcon from '@mui/icons-material/EventBusy';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import InsightsIcon from '@mui/icons-material/Insights';
import QrCodeScannerIcon from '@mui/icons-material/QrCodeScanner';
import SecurityIcon from '@mui/icons-material/Security';
import TaskAltIcon from '@mui/icons-material/TaskAlt';
import { Link as RouterLink } from 'react-router-dom';
import type { Role, Session } from '../../shared/types';
import { useAuth } from '../auth/AuthProvider';
import { EmptyState } from '../components/EmptyState';
import { IndicatorsPanel } from '../components/IndicatorsPanel';
import { useNow } from '../hooks/useNow';
import { useSessions } from '../hooks/useSessions';
import { useTodayData, type TodayData } from '../hooks/useTodayData';
import { useI18n } from '../i18n';
import { brand } from '../theme';
import { formatShortDate } from '../utils/date';
import {
  absencesBeforeAlert,
  modulesAtRisk,
  pickHeroSession,
  sessionTiming,
  sessionsToClose,
  todaysSessions,
  upcomingSessions,
  type SessionTiming,
} from '../utils/today';

type Tone = 'urgent' | 'warning' | 'info' | 'neutral';

interface InboxItem {
  id: string;
  count?: number;
  icon?: ReactNode;
  title: string;
  description: string;
  tone: Tone;
  to: string;
  cta: string;
}

const TONE_COLOR: Record<Tone, string> = {
  urgent: brand.danger,
  warning: brand.amber,
  info: brand.azure,
  neutral: brand.navy,
};

/** Remplace {clé} dans une phrase déjà traduite. */
function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_m, key: string) => String(values[key] ?? ''));
}

function useLocale(): string {
  const { lang } = useI18n();
  return lang === 'ar' ? 'ar-DZ' : lang === 'en' ? 'en-US' : 'fr-FR';
}

function TimingLabel({ session, timing }: { session: Session; timing: SessionTiming }) {
  const { tr } = useI18n();
  const locale = useLocale();
  if (timing.kind === 'live') return <>{fill(tr('En cours · se termine dans {n} min'), { n: timing.minutesLeft })}</>;
  if (timing.kind === 'today') {
    return (
      <>
        {timing.minutesUntil <= 90
          ? fill(tr('Dans {n} min'), { n: timing.minutesUntil })
          : fill(tr('Aujourd’hui à {h}'), { h: session.creneau.debut })}
      </>
    );
  }
  if (timing.kind === 'tomorrow') return <>{fill(tr('Demain à {h}'), { h: session.creneau.debut })}</>;
  return (
    <>
      {formatShortDate(session.jour, locale)} · {session.creneau.debut}
    </>
  );
}

function buildInbox(
  role: Role,
  uid: string,
  data: TodayData,
  sessions: Session[],
  now: Date,
  tr: (text: string) => string,
): InboxItem[] {
  const items: InboxItem[] = [];
  const push = (item: InboxItem) => {
    if (item.count === undefined || item.count > 0) items.push(item);
  };
  const pendingJustifs = data.pendingJustifications?.length;
  const pendingRatt = data.rattrapages?.filter((r) => r.statut === 'en_attente') || [];

  if (role === 'A1' && data.absences) {
    const atRisk = modulesAtRisk(data.absences.summaries);
    const absences = data.absences.absences;
    push({
      id: 'risk',
      count: atRisk.length,
      title: tr('Module(s) au seuil d’absences'),
      description: tr('Une absence injustifiée de plus peut déclencher l’alerte.'),
      tone: atRisk.some((s) => s.alerte) ? 'urgent' : 'warning',
      to: '/mes-absences',
      cta: tr('Voir mes absences'),
    });
    push({
      id: 'refused',
      count: absences.filter((a) => a.justification?.statut === 'refuse').length,
      title: tr('Justificatif(s) refusé(s)'),
      description: tr('Déposez un nouveau document depuis vos absences.'),
      tone: 'warning',
      to: '/mes-absences',
      cta: tr('Redéposer'),
    });
    push({
      id: 'missing',
      count: absences.filter((a) => a.presence.statut === 'absent' && !a.justification).length,
      title: tr('Absence(s) sans justificatif'),
      description: tr('Joignez un justificatif pour qu’il soit examiné.'),
      tone: 'info',
      to: '/mes-absences',
      cta: tr('Justifier'),
    });
    push({
      id: 'review',
      count: absences.filter((a) => a.justification?.statut === 'en_attente').length,
      title: tr('Justificatif(s) en cours d’examen'),
      description: tr('Le chef de département n’a pas encore statué.'),
      tone: 'neutral',
      to: '/mes-absences',
      cta: tr('Suivre'),
    });
  }

  if (role === 'A2') {
    const toClose = sessionsToClose(sessions, uid, now);
    push({
      id: 'close',
      count: toClose.length,
      title: tr('Séance(s) à clôturer'),
      description: tr('Appel non clôturé sur les 7 derniers jours.'),
      tone: 'warning',
      to: toClose[0] ? `/seances/${toClose[0].id}/appel` : '/emploi-du-temps',
      cta: tr('Faire l’appel'),
    });
    push({
      id: 'ratt',
      count: pendingRatt.filter((r) => r.enseignantId === uid).length,
      title: tr('Rattrapage(s) en attente de décision'),
      description: tr('Proposés au chef de département.'),
      tone: 'info',
      to: '/emploi-du-temps#rattrapages',
      cta: tr('Suivre'),
    });
    push({
      id: 'todayTeach',
      count: todaysSessions(sessions, now).filter((s) => s.enseignantId === uid).length,
      title: tr('Séance(s) aujourd’hui'),
      description: tr('Votre journée d’enseignement.'),
      tone: 'neutral',
      to: '/emploi-du-temps',
      cta: tr('Voir l’EDT'),
    });
  }

  if (role === 'A3') {
    const today = todaysSessions(sessions, now);
    const horizon = new Date(now);
    horizon.setDate(horizon.getDate() + 7);
    const changes = sessions.filter(
      (s) =>
        (s.statut === 'rattrapage' || s.statut === 'annulee') &&
        sessionTiming(s, now) !== null &&
        new Date(`${s.jour}T00:00:00`) <= horizon,
    );
    push({
      id: 'todayAll',
      count: today.length,
      title: tr('Séance(s) aujourd’hui'),
      description: tr('Salles occupées dans votre périmètre.'),
      tone: 'neutral',
      to: '/emploi-du-temps',
      cta: tr('Voir l’emploi du temps'),
    });
    push({
      id: 'changes',
      count: changes.length,
      title: tr('Changement(s) sur 7 jours'),
      description: tr('Rattrapages et annulations à répercuter sur les salles.'),
      tone: 'info',
      to: '/emploi-du-temps',
      cta: tr('Voir l’emploi du temps'),
    });
  }

  if (role === 'N1') {
    push({
      id: 'justifs',
      count: pendingJustifs,
      title: tr('Justificatif(s) en attente'),
      description: tr('À accepter ou refuser (W2).'),
      tone: 'urgent',
      to: '/justificatifs?review=1',
      cta: tr('Revue rapide'),
    });
    push({
      id: 'ratt',
      count: data.rattrapages ? pendingRatt.length : undefined,
      title: tr('Rattrapage(s) à décider'),
      description: tr('Propositions des enseignants (W4).'),
      tone: 'warning',
      to: '/emploi-du-temps#rattrapages',
      cta: tr('Décider'),
    });
    push({
      id: 'excl',
      count: data.exclusions?.candidates.length,
      title: tr('Candidat(s) à l’exclusion'),
      description: tr('Étudiants au-delà du seuil, à instruire (W3).'),
      tone: 'warning',
      to: '/justificatifs?tab=3',
      cta: tr('Instruire'),
    });
    push({
      id: 'drafts',
      count: sessions.filter((s) => s.statut === 'brouillon').length,
      title: tr('Brouillon(s) à publier'),
      description: tr('Séances encore invisibles des étudiants.'),
      tone: 'info',
      to: '/emploi-du-temps',
      cta: tr('Publier'),
    });
    push({
      id: 'voeux',
      count: data.campaigns?.filter((c) => c.statut === 'ouverte').length,
      title: tr('Campagne(s) de vœux ouverte(s)'),
      description: tr('À clôturer avant l’affectation.'),
      tone: 'neutral',
      to: '/voeux',
      cta: tr('Voir les vœux'),
    });
  }

  if (role === 'N2') {
    push({
      id: 'confirm',
      count: data.exclusions?.cases.filter((c) => c.statut === 'proposee').length,
      title: tr('Exclusion(s) à confirmer'),
      description: tr('Propositions transmises par les chefs de département.'),
      tone: 'urgent',
      to: '/justificatifs?tab=3',
      cta: tr('Examiner'),
    });
  }

  if ((role === 'N2' || role === 'N3') && pendingJustifs !== undefined) {
    push({
      id: 'justifsRead',
      count: pendingJustifs,
      title: tr('Justificatif(s) en attente'),
      description: tr('Consultation en lecture seule.'),
      tone: 'neutral',
      to: '/justificatifs?tab=0',
      cta: tr('Consulter'),
    });
  }

  if (role === 'N2' || role === 'N3') {
    items.push({
      id: 'indicators',
      icon: <InsightsIcon />,
      title: tr(role === 'N3' ? 'Indicateurs globaux' : 'Indicateurs de la faculté'),
      description: tr('Présence, absences, charges et examens.'),
      tone: 'neutral',
      to: '/statistiques',
      cta: tr('Voir les indicateurs'),
    });
  }
  if (role === 'N3') {
    items.push({
      id: 'audit',
      icon: <SecurityIcon />,
      title: tr('Journal d’audit'),
      description: tr('Traçabilité des actions sensibles.'),
      tone: 'neutral',
      to: '/audit',
      cta: tr('Ouvrir le journal'),
    });
  }

  return items.slice(0, 4);
}

function InboxCard({ item }: { item: InboxItem }) {
  const { isRtl } = useI18n();
  const color = TONE_COLOR[item.tone];
  return (
    <Card sx={{ height: '100%', borderInlineStart: `3px solid ${color}` }}>
      <CardContent sx={{ height: '100%', display: 'flex', flexDirection: 'column', gap: 1 }}>
        <Stack direction="row" spacing={1.25} alignItems="center">
          {item.count !== undefined ? (
            <Typography
              component="span"
              sx={{ fontSize: '1.9rem', fontWeight: 700, lineHeight: 1, color, fontVariantNumeric: 'tabular-nums' }}
            >
              {item.count}
            </Typography>
          ) : (
            <Box aria-hidden sx={{ color, display: 'flex' }}>
              {item.icon}
            </Box>
          )}
          <Typography fontWeight={600} sx={{ lineHeight: 1.3 }}>
            {item.title}
          </Typography>
        </Stack>
        <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }}>
          {item.description}
        </Typography>
        <Box>
          <Button
            component={RouterLink}
            to={item.to}
            size="small"
            endIcon={<ArrowForwardIcon sx={{ transform: isRtl ? 'scaleX(-1)' : undefined }} />}
            sx={{ px: 1, ml: -1 }}
            aria-label={`${item.cta} — ${item.title}`}
          >
            {item.cta}
          </Button>
        </Box>
      </CardContent>
    </Card>
  );
}

function SectionTitle({ id, children, action }: { id: string; children: ReactNode; action?: ReactNode }) {
  return (
    <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1.5, mt: 4 }} gap={1}>
      <Typography id={id} variant="h2" component="h2">
        {children}
      </Typography>
      {action}
    </Stack>
  );
}

/** Cockpit « Aujourd'hui » : ce qui se passe maintenant, ce qui attend une action, puis le pilotage. */
export function DashboardPage() {
  const { role, claims, user, profile, delegation } = useAuth();
  const { t, tr, isRtl } = useI18n();
  const locale = useLocale();
  const now = useNow();
  const { sessions, loading: sessionsLoading, error: sessionsError, refetch } = useSessions();
  const { data, failed, loading: dataLoading } = useTodayData();
  const [scanHelpOpen, setScanHelpOpen] = useState(false);


  const currentRole: Role = role || 'A1';
  const uid = user?.uid || '';
  const hero = useMemo(() => pickHeroSession(sessions, now), [sessions, now]);
  const nextSessions = useMemo(
    () => upcomingSessions(sessions, now).filter((s) => s.id !== hero?.session.id).slice(0, 3),
    [sessions, now, hero?.session.id],
  );
  const inbox = useMemo(
    () => buildInbox(currentRole, uid, data, sessions, now, tr),
    [currentRole, uid, data, sessions, now, tr],
  );

  const name = profile?.nom?.split(' ')[0] || profile?.nom || '';
  const roleLabel = delegation ? tr('Adjoint pédagogique') : t.roles[currentRole];
  const scope = claims?.departement || claims?.faculte || tr('Périmètre global');
  const dateLabel = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(now);

  const arrow = <ArrowForwardIcon sx={{ transform: isRtl ? 'scaleX(-1)' : undefined }} />;

  function heroCta(session: Session, timing: SessionTiming) {
    const soon = timing.kind === 'live' || timing.kind === 'today';
    if (currentRole === 'A2' && soon && session.enseignantId === uid) {
      return (
        <Button component={RouterLink} to={`/seances/${session.id}/appel`} variant="contained" color="secondary" endIcon={arrow}>
          {tr('Faire l’appel')}
        </Button>
      );
    }
    if (currentRole === 'A1') {
      return soon ? (
        <Button variant="contained" startIcon={<QrCodeScannerIcon />} onClick={() => setScanHelpOpen(true)}>
          {tr('Scanner le QR')}
        </Button>
      ) : (
        <Button component={RouterLink} to="/ressources" variant="contained" endIcon={arrow}>
          {tr('Voir les ressources')}
        </Button>
      );
    }
    return (
      <Button component={RouterLink} to="/emploi-du-temps" variant="contained" endIcon={arrow}>
        {tr(currentRole === 'A2' ? 'Voir l’EDT' : 'Voir l’emploi du temps')}
      </Button>
    );
  }

  // ===== Radar =====
  const riskModules = data.absences ? modulesAtRisk(data.absences.summaries) : [];
  const topCandidates = [...(data.exclusions?.candidates || [])]
    .sort((a, b) => b.absencesInjustifiees - a.absencesInjustifiees)
    .slice(0, 5);
  const closeList = currentRole === 'A2' ? sessionsToClose(sessions, uid, now).slice(0, 5) : [];
  const showRadar =
    (currentRole === 'A1' && riskModules.length > 0) ||
    ((currentRole === 'N1' || currentRole === 'N2') && topCandidates.length > 0) ||
    (currentRole === 'A2' && closeList.length > 0);

  return (
    <>
      {/* En-tête : salutation, date, contexte */}
      <Box component="header" sx={{ mb: 3, pb: 2, borderBottom: '1px solid', borderColor: 'divider' }}>
        <Typography variant="h1">{name ? fill(tr('Bonjour, {name}'), { name }) : tr('Bonjour')}</Typography>
        <Typography color="text.secondary" sx={{ mt: 0.75, fontSize: '0.92rem', '&::first-letter': { textTransform: 'uppercase' } }}>
          {dateLabel} · {roleLabel} · {scope}
        </Typography>
      </Box>

      {/* Maintenant / Prochaine séance */}
      <Box component="section" aria-labelledby="today-now">
        <Typography id="today-now" variant="overline" color="text.secondary" component="h2" sx={{ display: 'block', mb: 1 }}>
          {hero?.timing.kind === 'live' ? tr('Maintenant') : tr('Prochaine séance')}
        </Typography>
        {sessionsLoading ? (
          <Skeleton variant="rounded" height={168} aria-label={tr('Chargement')} />
        ) : sessionsError ? (
          <Alert
            severity="error"
            action={
              <Button color="inherit" size="small" onClick={refetch}>
                {tr('Réessayer')}
              </Button>
            }
          >
            {sessionsError}
          </Alert>
        ) : hero ? (
          <Card
            sx={{
              borderColor: hero.timing.kind === 'live' ? brand.green : brand.border,
              backgroundColor: hero.timing.kind === 'live' ? alpha(brand.green, 0.03) : 'background.paper',
            }}
          >
            <CardContent>
              <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} justifyContent="space-between" alignItems={{ md: 'center' }}>
                <Box sx={{ minWidth: 0 }}>
                  <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mb: 1 }}>
                    <Chip
                      size="small"
                      label={<TimingLabel session={hero.session} timing={hero.timing} />}
                      sx={{
                        backgroundColor: hero.timing.kind === 'live' ? brand.green : alpha(brand.navy, 0.08),
                        color: hero.timing.kind === 'live' ? '#fff' : brand.navy,
                      }}
                    />
                    <Chip size="small" variant="outlined" label={hero.session.type} />
                    {hero.session.statut === 'rattrapage' && <Chip size="small" variant="outlined" label={tr('Rattrapage')} />}
                  </Stack>
                  <Typography variant="h2" component="p" sx={{ mb: 0.5, overflowWrap: 'anywhere' }}>
                    {hero.session.moduleIntitule}
                  </Typography>
                  <Typography color="text.secondary" variant="body2">
                    {hero.session.creneau.debut}–{hero.session.creneau.fin} · {hero.session.groupeLibelle} ·{' '}
                    {tr('Salle')} {hero.session.salleLibelle || hero.session.salleCode} · {hero.session.enseignantNom}
                  </Typography>
                </Box>
                <Box sx={{ flexShrink: 0 }}>{heroCta(hero.session, hero.timing)}</Box>
              </Stack>
            </CardContent>
          </Card>
        ) : (
          <EmptyState
            compact
            icon={<EventBusyIcon />}
            title={tr('Aucune séance à venir')}
            description={tr('Rien de prévu dans votre périmètre pour le moment.')}
            action={
              <Button component={RouterLink} to="/emploi-du-temps" variant="outlined" startIcon={<CalendarMonthIcon />}>
                {tr('Voir l’emploi du temps')}
              </Button>
            }
          />
        )}
      </Box>

      {/* À traiter */}
      <Box component="section" aria-labelledby="today-inbox">
        <SectionTitle id="today-inbox">{tr('À traiter')}</SectionTitle>
        <Box aria-live="polite" aria-busy={dataLoading || sessionsLoading}>
          {dataLoading || sessionsLoading ? (
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(4, 1fr)' }, gap: 2 }}>
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} variant="rounded" height={150} />
              ))}
            </Box>
          ) : inbox.length === 0 ? (
            <EmptyState compact icon={<TaskAltIcon />} title={tr('Rien à traiter pour le moment')} description={tr('Tout est à jour.')} />
          ) : (
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' },
                gap: 2,
              }}
            >
              {inbox.map((item) => (
                <InboxCard key={item.id} item={item} />
              ))}
            </Box>
          )}
          {!dataLoading && failed.length > 0 && (
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
              {tr('Certaines informations sont momentanément indisponibles.')}
            </Typography>
          )}
        </Box>
      </Box>

      {/* Radar */}
      {!dataLoading && showRadar && (
        <Box component="section" aria-labelledby="today-radar">
          <SectionTitle id="today-radar">{tr('Radar')}</SectionTitle>
          <Card>
            <List disablePadding>
              {currentRole === 'A1' &&
                riskModules.map((summary) => {
                  const left = absencesBeforeAlert(summary);
                  const color = summary.alerte ? 'error' : 'warning';
                  return (
                    <ListItemButton key={summary.moduleId} component={RouterLink} to="/mes-absences" divider sx={{ display: 'block', py: 1.5 }}>
                      <Stack direction="row" justifyContent="space-between" gap={1} flexWrap="wrap">
                        <Typography fontWeight={600}>{summary.moduleIntitule}</Typography>
                        <Chip size="small" color={color} variant="outlined" label={tr(summary.alerte ? 'Alerte' : 'Préavis')} />
                      </Stack>
                      <LinearProgress
                        variant="determinate"
                        color={color}
                        value={Math.min(100, (summary.absencesInjustifiees / (summary.seuil + 1)) * 100)}
                        sx={{ my: 1, height: 6 }}
                        aria-label={`${summary.absencesInjustifiees} / ${summary.seuil}`}
                      />
                      <Typography variant="body2" color="text.secondary">
                        {summary.absencesInjustifiees} {tr('absence(s) injustifiée(s)')} · {tr('seuil')} {summary.seuil} ·{' '}
                        {summary.alerte
                          ? tr('seuil dépassé')
                          : fill(tr('il reste {n} absence(s) avant l’alerte'), { n: left })}
                      </Typography>
                    </ListItemButton>
                  );
                })}
              {(currentRole === 'N1' || currentRole === 'N2') &&
                topCandidates.map((c) => (
                  <ListItemButton
                    key={`${c.etudiantId}-${c.moduleId}`}
                    component={RouterLink}
                    to="/justificatifs?tab=3"
                    divider
                    sx={{ py: 1.25, gap: 1, flexWrap: 'wrap', justifyContent: 'space-between' }}
                  >
                    <Box sx={{ minWidth: 0 }}>
                      <Typography fontWeight={600}>{c.etudiantNom}</Typography>
                      <Typography variant="body2" color="text.secondary">
                        {c.moduleIntitule} · {c.groupeLibelle}
                      </Typography>
                    </Box>
                    <Chip
                      size="small"
                      color="error"
                      variant="outlined"
                      label={`${c.absencesInjustifiees} abs. / ${tr('seuil')} ${c.seuil}`}
                    />
                  </ListItemButton>
                ))}
              {currentRole === 'A2' &&
                closeList.map((s) => (
                  <ListItemButton
                    key={s.id}
                    component={RouterLink}
                    to={`/seances/${s.id}/appel`}
                    divider
                    sx={{ py: 1.25, gap: 1, flexWrap: 'wrap', justifyContent: 'space-between' }}
                  >
                    <Box sx={{ minWidth: 0 }}>
                      <Typography fontWeight={600}>{s.moduleIntitule}</Typography>
                      <Typography variant="body2" color="text.secondary" sx={{ textTransform: 'capitalize' }}>
                        {formatShortDate(s.jour, locale)} · {s.creneau.debut} · {s.groupeLibelle}
                      </Typography>
                    </Box>
                    <Typography variant="body2" fontWeight={600} color="primary">
                      {tr('Clôturer l’appel')}
                    </Typography>
                  </ListItemButton>
                ))}
            </List>
          </Card>
        </Box>
      )}

      {/* Prochaines séances */}
      {!sessionsLoading && nextSessions.length > 0 && (
        <Box component="section" aria-labelledby="today-next">
          <SectionTitle
            id="today-next"
            action={
              <Button component={RouterLink} to="/emploi-du-temps" endIcon={arrow} size="small">
                {tr('Tout voir')}
              </Button>
            }
          >
            {tr('Prochaines séances')}
          </SectionTitle>
          <Card>
            <List disablePadding>
              {nextSessions.map((s) => {
                const timing = sessionTiming(s, now);
                return (
                  <ListItemButton
                    key={s.id}
                    component={RouterLink}
                    to="/emploi-du-temps"
                    divider
                    sx={{ py: 1.25, gap: 2, alignItems: 'flex-start' }}
                  >
                    <Box sx={{ width: { xs: 88, sm: 120 }, flexShrink: 0 }}>
                      <Typography variant="body2" fontWeight={600} sx={{ textTransform: 'capitalize' }}>
                        {timing?.kind === 'tomorrow' ? tr('Demain') : timing?.kind === 'today' || timing?.kind === 'live' ? tr('Aujourd’hui') : formatShortDate(s.jour, locale)}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {s.creneau.debut}–{s.creneau.fin}
                      </Typography>
                    </Box>
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography fontWeight={600} sx={{ overflowWrap: 'anywhere' }}>
                        {s.moduleIntitule}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        {s.type} · {s.groupeLibelle} · {tr('Salle')} {s.salleLibelle || s.salleCode}
                      </Typography>
                    </Box>
                  </ListItemButton>
                );
              })}
            </List>
          </Card>
        </Box>
      )}

      {/* Pilotage (après les actions) */}
      {(currentRole === 'N1' || currentRole === 'N2' || currentRole === 'N3') && (
        <Accordion sx={{ mt: 4 }} disableGutters slotProps={{ transition: { unmountOnExit: true } }}>
          <AccordionSummary expandIcon={<ExpandMoreIcon />} aria-controls="pilotage-content" id="pilotage-header">
            <Stack direction="row" spacing={1} alignItems="center">
              <InsightsIcon fontSize="small" sx={{ color: 'text.secondary' }} />
              <Typography fontWeight={600}>{tr('Pilotage — indicateurs')}</Typography>
            </Stack>
          </AccordionSummary>
          <AccordionDetails id="pilotage-content">
            <IndicatorsPanel />
          </AccordionDetails>
        </Accordion>
      )}

      <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 4, textAlign: 'center' }}>
        {t.noGradesNotice}
      </Typography>

      <Dialog open={scanHelpOpen} onClose={() => setScanHelpOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>{tr('Scanner le QR')}</DialogTitle>
        <DialogContent>
          <Typography variant="body2">
            {tr('Ouvrez l’appareil photo de votre téléphone et scannez le QR affiché par l’enseignant. Le lien ouvre la page de présence ; l’enseignant valide ensuite votre demande.')}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setScanHelpOpen(false)}>{tr('Fermer')}</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
