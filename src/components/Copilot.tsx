import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { alpha, useTheme } from '@mui/material/styles';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import CloseIcon from '@mui/icons-material/Close';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import SendIcon from '@mui/icons-material/Send';
import SupportAgentOutlinedIcon from '@mui/icons-material/SupportAgentOutlined';
import { useNavigate } from 'react-router-dom';
import type {
  AbsenceDashboard,
  ExclusionCandidate,
  ExclusionCase,
  Justification,
  Module,
  Role,
  Session,
} from '../../shared/types';
import { ApiError, apiFetch } from '../api';
import { useAuth } from '../auth/AuthProvider';
import { SEMESTER } from '../constants';
import { useI18n } from '../i18n';
import { brand } from '../theme';
import { parseCopilotIntent, SUGGESTED_PROMPTS, type CopilotIntent } from '../utils/copilot';
import { addDays, formatShortDate, isoDate } from '../utils/date';
import {
  absencesBeforeAlert,
  isActiveSession,
  modulesAtRisk,
  pickHeroSession,
  sessionsToClose,
  upcomingSessions,
} from '../utils/today';

interface AnswerLink {
  label: string;
  to: string;
}

interface Answer {
  title: string;
  lines?: string[];
  items?: { primary: string; secondary?: string }[];
  links?: AnswerLink[];
  tone?: 'info' | 'warning' | 'error';
  suggestions?: string[];
}

type Message = { id: number; from: 'user'; text: string } | { id: number; from: 'copilot'; answer: Answer };

interface DepartmentIndicators {
  departement: string;
  seancesPubliees: number;
  seancesBrouillon: number;
  appelsEffectues: number;
  tauxPresence: number;
  absencesEtudiants: number;
  justificatifsEnAttente: number;
  absencesEnseignants: number;
}

const CACHE_TTL_MS = 60_000;
const MAX_ITEMS = 5;

function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_m, key: string) => String(values[key] ?? ''));
}

/**
 * Copilote pédagogique en lecture seule : comprend quelques questions (FR/EN) par analyse locale,
 * lit les données via des GET existants (apiFetch : jeton + délégation), ne modifie jamais rien.
 */
export function Copilot() {
  const { role, user } = useAuth();
  const { lang, tr, isRtl } = useI18n();
  const locale = lang === 'ar' ? 'ar-DZ' : lang === 'en' ? 'en-US' : 'fr-FR';
  const theme = useTheme();
  const desktop = useMediaQuery(theme.breakpoints.up('md'));
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const nextId = useRef(1);
  const cache = useRef(new Map<string, { at: number; value: Promise<unknown> }>());
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Le cache appartient à l'utilisateur connecté (et à son mode adjoint éventuel).
  useEffect(() => {
    cache.current.clear();
    setMessages([]);
  }, [user?.uid, role]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages, busy]);

  /** GET mis en cache 60 s pendant la session ; rien n'est préchargé à l'ouverture de l'application. */
  const read = useCallback(<T,>(path: string): Promise<T> => {
    const hit = cache.current.get(path);
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value as Promise<T>;
    const value = apiFetch<T>(path);
    cache.current.set(path, { at: Date.now(), value });
    value.catch(() => cache.current.delete(path));
    return value;
  }, []);

  const sessions = useCallback(() => read<Session[]>(`/sessions?semestre=${encodeURIComponent(SEMESTER)}`), [read]);

  const sessionLine = useCallback(
    (s: Session) => ({
      primary: `${s.moduleIntitule} · ${s.type}`,
      secondary: `${formatShortDate(s.jour, locale)} · ${s.creneau.debut}–${s.creneau.fin} · ${s.groupeLibelle} · ${tr('Salle')} ${s.salleLibelle || s.salleCode}`,
    }),
    [locale, tr],
  );

  const answer = useCallback(
    async (intent: CopilotIntent, currentRole: Role): Promise<Answer> => {
      const uid = user?.uid || '';
      const now = new Date();
      const suggestions = SUGGESTED_PROMPTS[currentRole];
      const edt: AnswerLink = { label: tr('Voir l’emploi du temps'), to: '/emploi-du-temps' };

      if (!intent.allowed) {
        return {
          title: tr('Cette information n’est pas disponible pour votre profil.'),
          lines: [tr('Essayez plutôt une de ces questions :')],
          suggestions,
          tone: 'info',
        };
      }

      switch (intent.kind) {
        case 'help':
          return {
            title: intent.unknown ? tr('Je n’ai pas compris la question.') : tr('Voici ce que je peux faire'),
            lines: [
              tr('Je réponds à partir de vos données, en lecture seule : séances, absences, justificatifs, ressources, salles.'),
              tr('Je peux aussi vous emmener sur la bonne page.'),
            ],
            suggestions,
          };

        case 'write_request':
          return {
            title: tr('Je ne modifie aucune donnée.'),
            lines: [tr('Le copilote est en lecture seule. Vous pouvez faire cette action vous-même depuis la page concernée.')],
            links: intent.target ? [{ label: tr(intent.target.label), to: intent.target.path }] : [edt],
          };

        case 'navigate':
          return intent.target
            ? { title: fill(tr('Page « {page} »'), { page: tr(intent.target.label) }), links: [{ label: tr('Ouvrir'), to: intent.target.path }] }
            : { title: tr('Je n’ai pas trouvé cette page.'), suggestions };

        case 'next_session': {
          const hero = pickHeroSession(await sessions(), now);
          if (!hero) return { title: tr('Aucune séance à venir'), lines: [tr('Rien de prévu dans votre périmètre pour le moment.')], links: [edt] };
          const s = hero.session;
          const when =
            hero.timing.kind === 'live'
              ? fill(tr('En cours · se termine dans {n} min'), { n: hero.timing.minutesLeft })
              : hero.timing.kind === 'today'
                ? fill(tr('Aujourd’hui à {h}'), { h: s.creneau.debut })
                : hero.timing.kind === 'tomorrow'
                  ? fill(tr('Demain à {h}'), { h: s.creneau.debut })
                  : `${formatShortDate(s.jour, locale)} · ${s.creneau.debut}`;
          const links: AnswerLink[] = [];
          if (currentRole === 'A2' && s.enseignantId === uid && (hero.timing.kind === 'live' || hero.timing.kind === 'today')) {
            links.push({ label: tr('Faire l’appel'), to: `/seances/${s.id}/appel` });
          }
          links.push(edt);
          return {
            title: `${s.moduleIntitule} · ${s.type}`,
            lines: [when, `${s.creneau.debut}–${s.creneau.fin} · ${s.groupeLibelle} · ${tr('Salle')} ${s.salleLibelle || s.salleCode}`, s.enseignantNom],
            links,
          };
        }

        case 'today_sessions': {
          const day = intent.day === 'tomorrow' ? isoDate(addDays(now, 1)) : isoDate(now);
          const list = (await sessions())
            .filter((s) => s.jour === day && isActiveSession(s))
            .sort((a, b) => a.creneau.debut.localeCompare(b.creneau.debut));
          const label = intent.day === 'tomorrow' ? tr('Demain') : tr('Aujourd’hui');
          if (!list.length) return { title: `${label} · ${tr('Aucune séance')}`, links: [edt] };
          return {
            title: `${label} · ${list.length} ${tr('séance(s)')}`,
            items: list.slice(0, 8).map(sessionLine),
            links: [edt],
          };
        }

        case 'room_info': {
          const all = await sessions();
          if (!intent.query) {
            const hero = pickHeroSession(all, now);
            if (!hero) return { title: tr('Aucune séance à venir'), links: [edt] };
            return {
              title: fill(tr('Votre prochaine séance a lieu en salle {room}.'), { room: hero.session.salleLibelle || hero.session.salleCode }),
              items: [sessionLine(hero.session)],
              links: [edt],
            };
          }
          const needle = intent.query.toLowerCase();
          const inRoom = upcomingSessions(all, now).filter(
            (s) => s.salleCode.toLowerCase() === needle || (s.salleLibelle || '').toLowerCase().includes(needle),
          );
          if (!inRoom.length) {
            return {
              title: fill(tr('Aucune séance prévue en salle {room} dans votre périmètre.'), { room: intent.query.toUpperCase() }),
              links: [edt],
            };
          }
          return {
            title: fill(tr('Prochaines séances en salle {room}'), { room: inRoom[0].salleLibelle || inRoom[0].salleCode }),
            items: inRoom.slice(0, MAX_ITEMS).map(sessionLine),
            links: [edt],
          };
        }

        case 'my_absences': {
          const data = await read<AbsenceDashboard>('/me/absences');
          const injustifiees = data.summaries.reduce((sum, s) => sum + s.absencesInjustifiees, 0);
          const justifiees = data.summaries.reduce((sum, s) => sum + s.absencesJustifiees, 0);
          const enAttente = data.absences.filter((a) => a.justification?.statut === 'en_attente').length;
          return {
            title: fill(tr('{n} absence(s) enregistrée(s)'), { n: data.absences.length }),
            lines: [
              `${injustifiees} ${tr('injustifiée(s)')} · ${justifiees} ${tr('justifiée(s)')} · ${enAttente} ${tr('justificatif(s) en cours d’examen')}`,
            ],
            items: data.summaries
              .filter((s) => s.absences > 0)
              .slice(0, 8)
              .map((s) => ({ primary: s.moduleIntitule, secondary: `${s.absencesInjustifiees} ${tr('absence(s) injustifiée(s)')} · ${tr('seuil')} ${s.seuil}` })),
            links: [{ label: tr('Voir mes absences'), to: '/mes-absences' }],
          };
        }

        case 'thresholds': {
          if (currentRole === 'A1') {
            const data = await read<AbsenceDashboard>('/me/absences');
            const tracked = data.summaries.filter((s) => s.comptee !== false);
            const risk = modulesAtRisk(tracked);
            return {
              title: risk.length ? fill(tr('{n} module(s) au seuil ou au-delà'), { n: risk.length }) : tr('Aucun module en alerte'),
              items: tracked.slice(0, 8).map((s) => ({
                primary: s.moduleIntitule,
                secondary: s.alerte
                  ? `${s.absencesInjustifiees}/${s.seuil} · ${tr('seuil dépassé')}`
                  : `${s.absencesInjustifiees}/${s.seuil} · ${fill(tr('il reste {n} absence(s) avant l’alerte'), { n: absencesBeforeAlert(s) })}`,
              })),
              links: [{ label: tr('Voir mes absences'), to: '/mes-absences' }],
              tone: risk.some((s) => s.alerte) ? 'warning' : undefined,
            };
          }
          const catalog = await read<{ modules: Module[] }>('/catalog');
          return {
            title: tr('Seuils d’absence par module'),
            items: catalog.modules.slice(0, 8).map((m) => ({
              primary: m.intitule,
              secondary: m.absencesComptees === false ? tr('non comptée') : `${tr('seuil')} ${m.seuilAbsences} ${tr('absences injustifiées')}`,
            })),
            links: currentRole === 'N1' ? [{ label: tr('Modifier les seuils'), to: '/justificatifs?tab=1' }] : [],
          };
        }

        case 'pending_justifications': {
          const list = await read<Justification[]>('/justifications?statut=en_attente');
          const sorted = [...list].sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));
          return {
            title: list.length ? fill(tr('{n} justificatif(s) en attente'), { n: list.length }) : tr('Aucun justificatif en attente.'),
            items: sorted.slice(0, MAX_ITEMS).map((j) => ({
              primary: j.etudiantNom,
              secondary: `${j.moduleIntitule} · ${tr('séance du')} ${formatShortDate(j.seanceDate, locale)}`,
            })),
            lines: currentRole === 'N1' ? undefined : [tr('Consultation en lecture seule.')],
            links: list.length
              ? [currentRole === 'N1' ? { label: tr('Ouvrir la revue rapide'), to: '/justificatifs?review=1' } : { label: tr('Consulter'), to: '/justificatifs?tab=0' }]
              : [],
          };
        }

        case 'sessions_to_close': {
          const list = sessionsToClose(await sessions(), uid, now);
          return {
            title: list.length ? fill(tr('{n} séance(s) à clôturer'), { n: list.length }) : tr('Tous vos appels sont clôturés.'),
            items: list.slice(0, MAX_ITEMS).map(sessionLine),
            links: list.length ? [{ label: tr('Clôturer l’appel'), to: `/seances/${list[0].id}/appel` }] : [edt],
          };
        }

        case 'drafts': {
          const list = (await sessions())
            .filter((s) => s.statut === 'brouillon')
            .sort((a, b) => a.jour.localeCompare(b.jour) || a.creneau.debut.localeCompare(b.creneau.debut));
          return {
            title: list.length ? fill(tr('{n} brouillon(s) à publier'), { n: list.length }) : tr('Aucun brouillon en attente'),
            items: list.slice(0, MAX_ITEMS).map(sessionLine),
            links: [{ label: tr('Publier depuis l’emploi du temps'), to: '/emploi-du-temps' }],
          };
        }

        case 'exclusions': {
          const data = await read<{ candidates: ExclusionCandidate[]; cases: ExclusionCase[] }>('/exclusions');
          const proposed = data.cases.filter((c) => c.statut === 'proposee');
          const lines = [
            `${data.candidates.length} ${tr('candidat(s) au-delà du seuil')}`,
            `${proposed.length} ${tr('proposition(s) en attente de décision du doyen')}`,
          ];
          const top = currentRole === 'N2' ? proposed : [...data.candidates].sort((a, b) => b.absencesInjustifiees - a.absencesInjustifiees);
          return {
            title: tr('Exclusions (W3)'),
            lines,
            items: top.slice(0, MAX_ITEMS).map((c) => ({ primary: c.etudiantNom, secondary: c.moduleIntitule })),
            links: [{ label: tr('Ouvrir les exclusions'), to: '/justificatifs?tab=3' }],
          };
        }

        case 'indicators': {
          const rows = await read<DepartmentIndicators[]>(`/indicators?semestre=${encodeURIComponent(SEMESTER)}`);
          if (!rows.length) return { title: tr('Aucun indicateur disponible.'), links: [{ label: tr('Voir les indicateurs'), to: '/statistiques' }] };
          const sum = (key: keyof DepartmentIndicators) => rows.reduce((acc, r) => acc + Number(r[key] || 0), 0);
          const presence = rows.reduce((acc, r) => acc + r.tauxPresence, 0) / rows.length;
          return {
            title: fill(tr('Indicateurs · {n} département(s)'), { n: rows.length }),
            items: [
              { primary: tr('Séances publiées'), secondary: String(sum('seancesPubliees')) },
              { primary: tr('Appels effectués'), secondary: String(sum('appelsEffectues')) },
              { primary: tr('Taux de présence moyen'), secondary: `${Math.round(presence * 100)} %` },
              { primary: tr('Justificatifs en attente'), secondary: String(sum('justificatifsEnAttente')) },
              { primary: tr('Absences enseignants'), secondary: String(sum('absencesEnseignants')) },
            ],
            links: [{ label: tr('Voir les indicateurs'), to: '/statistiques' }],
          };
        }

        case 'resources': {
          const catalog = await read<{ modules: Module[] }>('/catalog');
          const needle = (intent.query || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
          const modules = needle
            ? catalog.modules.filter((m) =>
                `${m.id} ${m.intitule}`.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().includes(needle),
              )
            : catalog.modules;
          return {
            title: modules.length
              ? fill(tr('{n} module(s) avec des ressources accessibles'), { n: modules.length })
              : tr('Aucun module ne correspond à votre recherche.'),
            items: modules.slice(0, 8).map((m) => ({ primary: m.intitule, secondary: `${m.id} · ${m.niveau}` })),
            lines: [tr('Ouvrez la page Ressources pour l’aperçu, les favoris et la recherche par titre.')],
            links: [{ label: tr('Ouvrir les ressources'), to: '/ressources' }],
          };
        }

        default:
          return { title: tr('Je n’ai pas compris la question.'), suggestions };
      }
    },
    [user?.uid, tr, read, sessions, sessionLine, locale],
  );

  const ask = useCallback(
    /** `parseAs` : question française d'origine d'une suggestion (affichée traduite). */
    async (text: string, parseAs?: string) => {
      const question = text.trim();
      if (!question || busy || !role) return;
      setInput('');
      setMessages((prev) => [...prev, { id: nextId.current++, from: 'user', text: question }]);
      setBusy(true);
      let reply: Answer;
      try {
        reply = await answer(parseCopilotIntent(parseAs || question, role), role);
      } catch (err) {
        reply =
          err instanceof ApiError && (err.status === 403 || err.status === 401)
            ? { title: tr('Cette information n’est pas accessible avec votre profil.'), tone: 'info' }
            : {
                title: tr('Je n’ai pas pu récupérer ces informations.'),
                lines: [err instanceof Error ? err.message : '', tr('Réessayez dans un instant.')].filter(Boolean),
                tone: 'error',
              };
      }
      setMessages((prev) => [...prev, { id: nextId.current++, from: 'copilot', answer: reply }]);
      setBusy(false);
      window.setTimeout(() => inputRef.current?.focus(), 0);
    },
    [answer, busy, role, tr],
  );

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void ask(input);
    }
  }

  function go(to: string) {
    navigate(to);
    if (!desktop) setOpen(false);
  }

  if (!role) return null;
  const suggestions = SUGGESTED_PROMPTS[role];

  return (
    <>
      {desktop ? (
        <Button
          variant="text"
          startIcon={<SupportAgentOutlinedIcon />}
          onClick={() => setOpen(true)}
          className="no-print"
          aria-haspopup="dialog"
          sx={{ color: 'text.primary', whiteSpace: 'nowrap' }}
        >
          {tr('Copilote')}
        </Button>
      ) : (
        <Tooltip title={tr('Copilote')}>
          <IconButton onClick={() => setOpen(true)} aria-label={tr('Copilote')} aria-haspopup="dialog" className="no-print" sx={{ color: 'text.primary' }}>
            <SupportAgentOutlinedIcon />
          </IconButton>
        </Tooltip>
      )}

      <Drawer
        anchor={isRtl ? 'left' : 'right'}
        open={open}
        onClose={() => setOpen(false)}
        className="no-print"
        slotProps={{
          paper: {
            role: 'dialog',
            'aria-labelledby': 'copilot-title',
            sx: { width: { xs: '100%', sm: 420 }, display: 'flex', flexDirection: 'column' },
          },
        }}
      >
        <Stack direction="row" alignItems="center" spacing={1} sx={{ px: 2, py: 1.5, borderBottom: `1px solid ${brand.border}` }}>
          <SupportAgentOutlinedIcon sx={{ color: brand.navy }} aria-hidden />
          <Typography id="copilot-title" variant="h3" component="h2" sx={{ flex: 1 }}>
            {tr('Copilote pédagogique')}
          </Typography>
          <IconButton onClick={() => setOpen(false)} aria-label={tr('Fermer')}>
            <CloseIcon />
          </IconButton>
        </Stack>

        <Box ref={listRef} sx={{ flex: 1, overflowY: 'auto', px: 2, py: 2, backgroundColor: brand.canvas }}>
          <Stack spacing={1.5}>
            <Paper variant="outlined" sx={{ p: 1.5 }}>
              <Typography variant="body2">
                {tr('Posez une question sur vos séances, absences, justificatifs ou ressources. Je réponds à partir des données de la plateforme.')}
              </Typography>
              <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mt: 1, color: 'text.secondary' }}>
                <LockOutlinedIcon sx={{ fontSize: 16 }} aria-hidden />
                <Typography variant="caption">{tr('Lecture seule · Aucune donnée n’est modifiée.')}</Typography>
              </Stack>
            </Paper>

            <Box role="log" aria-live="polite" aria-relevant="additions" aria-label={tr('Conversation')}>
              <Stack spacing={1.5}>
                {messages.map((message) =>
                  message.from === 'user' ? (
                    <Box
                      key={message.id}
                      sx={{
                        alignSelf: 'flex-end',
                        maxWidth: '85%',
                        px: 1.5,
                        py: 1,
                        borderRadius: 1,
                        backgroundColor: brand.navy,
                        color: '#fff',
                        overflowWrap: 'anywhere',
                      }}
                    >
                      <Typography variant="body2">{message.text}</Typography>
                    </Box>
                  ) : (
                    <AnswerCard key={message.id} answer={message.answer} onNavigate={go} onAsk={(text, parseAs) => void ask(text, parseAs)} isRtl={isRtl} />
                  ),
                )}
                {busy && (
                  <Stack direction="row" spacing={1} alignItems="center" sx={{ color: 'text.secondary' }}>
                    <CircularProgress size={16} />
                    <Typography variant="body2">{tr('Recherche en cours…')}</Typography>
                  </Stack>
                )}
              </Stack>
            </Box>

            {messages.length === 0 && (
              <Box>
                <Typography variant="overline" color="text.secondary" component="p">
                  {tr('Suggestions')}
                </Typography>
                <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                  {suggestions.map((prompt) => (
                    <Chip key={prompt} label={tr(prompt)} clickable variant="outlined" onClick={() => void ask(tr(prompt), prompt)} sx={{ backgroundColor: '#fff' }} />
                  ))}
                </Stack>
              </Box>
            )}
          </Stack>
        </Box>

        <Box component="form" onSubmit={(e) => { e.preventDefault(); void ask(input); }} sx={{ p: 1.5, borderTop: `1px solid ${brand.border}` }}>
          <Stack direction="row" spacing={1} alignItems="flex-end">
            <TextField
              inputRef={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder={tr('Votre question…')}
              multiline
              maxRows={4}
              fullWidth
              size="small"
              disabled={busy}
              inputProps={{ 'aria-label': tr('Votre question') }}
              helperText={tr('Entrée pour envoyer · Maj+Entrée pour aller à la ligne')}
            />
            <IconButton type="submit" color="primary" disabled={busy || !input.trim()} aria-label={tr('Envoyer')} sx={{ mb: 3 }}>
              <SendIcon sx={{ transform: isRtl ? 'scaleX(-1)' : undefined }} />
            </IconButton>
          </Stack>
        </Box>
      </Drawer>
    </>
  );
}

function AnswerCard({
  answer,
  onNavigate,
  onAsk,
  isRtl,
}: {
  answer: Answer;
  onNavigate: (to: string) => void;
  onAsk: (text: string, parseAs?: string) => void;
  isRtl: boolean;
}) {
  const { tr } = useI18n();
  const body = (
    <Stack spacing={1}>
      <Typography fontWeight={600} variant="body2">
        {answer.title}
      </Typography>
      {answer.lines?.map((line, index) => (
        <Typography key={index} variant="body2" color="text.secondary">
          {line}
        </Typography>
      ))}
      {answer.items && answer.items.length > 0 && (
        <Box component="ul" sx={{ m: 0, p: 0, listStyle: 'none' }}>
          {answer.items.map((item, index) => (
            <Box component="li" key={index} sx={{ py: 0.75, borderTop: index ? `1px solid ${brand.border}` : undefined }}>
              <Typography variant="body2" fontWeight={500}>
                {item.primary}
              </Typography>
              {item.secondary && (
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                  {item.secondary}
                </Typography>
              )}
            </Box>
          ))}
        </Box>
      )}
      {answer.links && answer.links.length > 0 && (
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          {answer.links.map((link) => (
            <Button
              key={link.to + link.label}
              size="small"
              variant="outlined"
              onClick={() => onNavigate(link.to)}
              endIcon={<ArrowForwardIcon sx={{ transform: isRtl ? 'scaleX(-1)' : undefined }} />}
            >
              {link.label}
            </Button>
          ))}
        </Stack>
      )}
      {answer.suggestions && (
        <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
          {answer.suggestions.map((prompt) => (
            <Chip key={prompt} size="small" label={tr(prompt)} clickable variant="outlined" onClick={() => onAsk(tr(prompt), prompt)} />
          ))}
        </Stack>
      )}
    </Stack>
  );
  if (answer.tone === 'error' || answer.tone === 'warning') {
    return <Alert severity={answer.tone} icon={false}>{body}</Alert>;
  }
  return (
    <Paper
      variant="outlined"
      sx={{ p: 1.5, maxWidth: '100%', borderColor: answer.tone === 'info' ? alpha(brand.azure, 0.4) : brand.border }}
    >
      {body}
    </Paper>
  );
}
