import { useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import AccessTimeIcon from '@mui/icons-material/AccessTime';
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import EditIcon from '@mui/icons-material/Edit';
import EventRepeatIcon from '@mui/icons-material/EventRepeat';
import PersonOutlineIcon from '@mui/icons-material/PersonOutline';
import PlaceOutlinedIcon from '@mui/icons-material/PlaceOutlined';
import RepeatIcon from '@mui/icons-material/Repeat';
import VisibilityIcon from '@mui/icons-material/Visibility';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import Stack from '@mui/material/Stack';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { alpha, useTheme } from '@mui/material/styles';
import { Link as RouterLink } from 'react-router-dom';
import type { Role, Session, SessionStatus, TimeSlot } from '../../shared/types';
import { brand } from '../theme';
import { formatLongDate, parseIso, todayIso } from '../utils/date';
import {
  computeCalendarBounds,
  layoutDaySessions,
  minutesToTime,
  moveSessionSlot,
  timeToMinutes,
} from '../utils/calendar';
import { StatusChip } from './StatusChip';
import { useI18n } from '../i18n';

const HOUR_HEIGHT = 64;
const TIME_GUTTER = 68;
const CALENDAR_MIN_WIDTH = 760;

interface DropPreview {
  day: string;
  topMinutes: number;
  heightMinutes: number;
  slot: TimeSlot;
}

export interface TimetableCalendarProps {
  days: string[];
  sessions: Session[];
  role: Role;
  canEdit: boolean;
  onEditDraft: (session: Session) => void;
  onDeleteDraft?: (session: Session) => void;
  onProposeRattrapage: (session: Session) => void;
  onMoveSession: (session: Session, jour: string, creneau: TimeSlot) => Promise<void>;
}

function statusAccent(status: SessionStatus, fallback: string): string {
  if (status === 'brouillon') return brand.amber;
  if (status === 'rattrapage') return brand.azure;
  if (status === 'annulee') return brand.danger;
  return fallback;
}

function buildSessionAriaLabel(session: Session, tr: (text: string) => string): string {
  return `${session.moduleIntitule}, ${session.type}, ${tr('groupe')} ${session.groupeLibelle}, ${session.creneau.debut} ${tr('à')} ${session.creneau.fin}, ${session.salleLibelle}, ${session.enseignantNom}`;
}

export function TimetableCalendar({
  days,
  sessions,
  role,
  canEdit,
  onEditDraft,
  onDeleteDraft,
  onProposeRattrapage,
  onMoveSession,
}: TimetableCalendarProps) {
  const { lang, tr } = useI18n();
  const locale = lang === 'ar' ? 'ar-DZ' : lang === 'en' ? 'en-US' : 'fr-FR';
  const theme = useTheme();
  const isDesktop = useMediaQuery(theme.breakpoints.up('md'));
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState<Session | null>(null);
  const [dropPreview, setDropPreview] = useState<DropPreview | null>(null);
  const [selected, setSelected] = useState<Session | null>(null);

  const bounds = useMemo(() => computeCalendarBounds(sessions), [sessions]);
  const bodyHeight = Math.max(420, ((bounds.end - bounds.start) / 60) * HOUR_HEIGHT);
  const hours = useMemo(() => {
    const result: number[] = [];
    for (let minute = bounds.start; minute <= bounds.end; minute += 60) result.push(minute);
    return result;
  }, [bounds.start, bounds.end]);

  const today = todayIso();
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const nowTop = ((nowMinutes - bounds.start) / 60) * HOUR_HEIGHT;
  const showNowLine = days.includes(today) && nowMinutes >= bounds.start && nowMinutes <= bounds.end;
  const todayIsoValue = todayIso();
  const [mobileDay, setMobileDay] = useState<string>(
    days.includes(todayIsoValue) ? todayIsoValue : days[0] || todayIsoValue,
  );

  const grouped = useMemo(() => {
    const map = new Map<string, ReturnType<typeof layoutDaySessions>>();
    for (const day of days) {
      map.set(
        day,
        layoutDaySessions(sessions.filter((session) => session.jour === day)),
      );
    }
    return map;
  }, [days, sessions]);

  const dayMeta = useMemo(
    () =>
      days.map((day) => {
        const date = parseIso(day);
        return {
          iso: day,
          weekday: new Intl.DateTimeFormat(locale, { weekday: 'short' })
            .format(date)
            .replace('.', ''),
          dayNumber: new Intl.DateTimeFormat(locale, { day: '2-digit' }).format(date),
          month: new Intl.DateTimeFormat(locale, { month: 'short' })
            .format(date)
            .replace('.', ''),
          isToday: day === todayIsoValue,
          count: grouped.get(day)?.length || 0,
        };
      }),
    [days, grouped, todayIsoValue, locale],
  );

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    if (!days.includes(todayIsoValue)) return;
    const top = ((nowMinutes - bounds.start) / 60) * HOUR_HEIGHT - 96;
    scroller.scrollTop = Math.max(0, top);
    // Only reposition when the displayed week changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days[0]]);

  useEffect(() => {
    setMobileDay((current) =>
      days.includes(current) ? current : days.includes(todayIsoValue) ? todayIsoValue : days[0] || todayIsoValue,
    );
  }, [days, todayIsoValue]);

  const mobileDaySessions = useMemo(
    () =>
      sessions
        .filter((session) => session.jour === mobileDay)
        .sort(
          (a, b) =>
            a.creneau.debut.localeCompare(b.creneau.debut) ||
            a.moduleIntitule.localeCompare(b.moduleIntitule),
        ),
    [sessions, mobileDay],
  );

  const mobileDayMeta = dayMeta.find((day) => day.iso === mobileDay);

  function slotFromPointer(event: DragEvent<HTMLDivElement>, session: Session): TimeSlot | null {
    const rect = event.currentTarget.getBoundingClientRect();
    const offsetY = Math.min(Math.max(0, event.clientY - rect.top), rect.height);
    const pointerMinutes = bounds.start + (offsetY / HOUR_HEIGHT) * 60;
    return moveSessionSlot(session, pointerMinutes, bounds, 15);
  }

  function handleDragStart(event: DragEvent<HTMLDivElement>, session: Session) {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', session.id);
    setSelected(null);
    setDragging(session);
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>, day: string) {
    if (!dragging) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const slot = slotFromPointer(event, dragging);
    if (!slot) {
      setDropPreview(null);
      return;
    }
    const start = timeToMinutes(slot.debut);
    setDropPreview({
      day,
      topMinutes: start,
      heightMinutes: Math.max(15, timeToMinutes(slot.fin) - start),
      slot,
    });
  }

  function handleDrop(event: DragEvent<HTMLDivElement>, day: string) {
    event.preventDefault();
    const session = dragging;
    const slot = session ? slotFromPointer(event, session) : null;
    setDragging(null);
    setDropPreview(null);
    if (session && slot) {
      void onMoveSession(session, day, slot);
    }
  }

  function clearDrag() {
    setDragging(null);
    setDropPreview(null);
  }

  function openSession(session: Session) {
    setSelected(session);
  }

  function handleCardKeyDown(event: KeyboardEvent<HTMLDivElement>, session: Session) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openSession(session);
    }
  }

  const canCall = role === 'A2' && selected?.statut !== 'annulee';
  const canProposeRattrapage = role === 'A2' && selected?.statut === 'publiee';
  const canEditDraft = role === 'N1' && selected?.statut === 'brouillon';
  const canInspectRoster =
    (role === 'N1' || role === 'N2' || role === 'N3') &&
    (selected?.statut === 'publiee' || selected?.statut === 'rattrapage');
  const canInspectAttendance =
    (role === 'A2' || role === 'N1' || role === 'N2' || role === 'N3') &&
    selected?.statut === 'annulee';

  return (
    <>
      {isDesktop ? (
      <Box
        className="timetable-calendar"
        sx={{
          border: '1px solid',
          borderColor: 'divider',
          borderRadius: '8px',
          bgcolor: 'background.paper',
          overflow: 'hidden',
        }}
      >
        <Box ref={scrollRef} className="timetable-calendar-scroll" sx={{ overflow: 'auto', maxHeight: 'min(72vh, 760px)' }}>
          <Box className="timetable-calendar-inner" sx={{ minWidth: CALENDAR_MIN_WIDTH }}>
            <Box
              className="timetable-calendar-header"
              sx={{
                display: 'grid',
                gridTemplateColumns: `${TIME_GUTTER}px repeat(${days.length}, minmax(0, 1fr))`,
                position: 'sticky',
                top: 0,
                zIndex: 8,
                bgcolor: '#ffffff',
                borderBottom: '1px solid',
                borderColor: 'divider',
              }}
            >
              <Box
                sx={{
                  p: 1.25,
                  display: 'flex',
                  alignItems: 'flex-end',
                  justifyContent: 'center',
                  borderRight: '1px solid',
                  borderColor: 'divider',
                }}
              >
                <Typography variant="caption" color="text.secondary" fontWeight={700}>
                  GMT+1
                </Typography>
              </Box>
              {dayMeta.map((day) => (
                <Box
                  key={day.iso}
                  sx={{
                    px: 1.25,
                    py: 1,
                    borderRight: '1px solid',
                    borderColor: 'divider',
                    bgcolor: day.isToday ? alpha(theme.palette.primary.main, 0.055) : 'transparent',
                  }}
                >
                  <Stack direction="row" alignItems="center" justifyContent="space-between" gap={0.75}>
                    <Box sx={{ minWidth: 0 }}>
                      <Typography
                        variant="caption"
                        color={day.isToday ? 'primary.main' : 'text.secondary'}
                        sx={{
                          display: 'block',
                          textTransform: 'uppercase',
                          fontWeight: 600,
                          letterSpacing: '0.06em',
                          lineHeight: 1.2,
                        }}
                      >
                        {day.weekday}
                      </Typography>
                      <Stack direction="row" alignItems="baseline" spacing={0.5}>
                        <Typography
                          sx={{
                            fontSize: 22,
                            lineHeight: 1.2,
                            fontWeight: 600,
                            letterSpacing: '-0.02em',
                            color: day.isToday ? 'primary.main' : 'text.primary',
                          }}
                        >
                          {day.dayNumber}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {day.month}
                        </Typography>
                      </Stack>
                    </Box>
                    <Chip
                      label={day.count}
                      size="small"
                      variant={day.isToday ? 'filled' : 'outlined'}
                      color={day.isToday ? 'primary' : 'default'}
                      sx={{ minWidth: 26 }}
                    />
                  </Stack>
                </Box>
              ))}
            </Box>

            <Box
              className="timetable-calendar-body"
              sx={{
                display: 'grid',
                gridTemplateColumns: `${TIME_GUTTER}px repeat(${days.length}, minmax(0, 1fr))`,
                position: 'relative',
              }}
            >
              <Box
                sx={{
                  position: 'relative',
                  height: bodyHeight,
                  borderRight: '1px solid',
                  borderColor: 'divider',
                  bgcolor: 'background.default',
                }}
              >
                {hours.map((minute, index) => (
                  <Typography
                    key={minute}
                    component="span"
                    variant="caption"
                    color="text.secondary"
                    sx={{
                      position: 'absolute',
                      top: (index * HOUR_HEIGHT) - 7,
                      right: 10,
                      fontSize: 11,
                      fontWeight: 600,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {minutesToTime(minute)}
                  </Typography>
                ))}
              </Box>

              {days.map((day) => {
                const positioned = grouped.get(day) || [];
                const isToday = day === todayIsoValue;
                const showPreview = dropPreview?.day === day;
                return (
                  <Box
                    key={day}
                    onDragOver={(event) => handleDragOver(event, day)}
                    onDrop={(event) => handleDrop(event, day)}
                    sx={{
                      position: 'relative',
                      height: bodyHeight,
                      borderRight: '1px solid',
                      borderColor: 'divider',
                      bgcolor: isToday ? alpha(theme.palette.primary.main, 0.018) : 'transparent',
                      backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${HOUR_HEIGHT - 1}px, ${theme.palette.divider} ${HOUR_HEIGHT - 1}px, ${theme.palette.divider} ${HOUR_HEIGHT}px)`,
                      transition: 'background-color 160ms ease',
                      ...(dragging && {
                        bgcolor: alpha(theme.palette.primary.main, 0.035),
                        backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${HOUR_HEIGHT - 1}px, ${alpha(theme.palette.primary.main, 0.16)} ${HOUR_HEIGHT - 1}px, ${alpha(theme.palette.primary.main, 0.16)} ${HOUR_HEIGHT}px)`,
                      }),
                    }}
                  >
                    {isToday && showNowLine && (
                      <Box
                        aria-hidden
                        sx={{
                          position: 'absolute',
                          left: 0,
                          right: 0,
                          top: nowTop,
                          zIndex: 4,
                          pointerEvents: 'none',
                          '&::after': {
                            content: '""',
                            position: 'absolute',
                            left: 0,
                            right: 0,
                            top: 0,
                            borderTop: `1px solid ${theme.palette.error.main}`,
                          },
                        }}
                      />
                    )}

                    {showPreview && (
                      <Box
                        sx={{
                          position: 'absolute',
                          left: 6,
                          right: 6,
                          top: ((dropPreview.topMinutes - bounds.start) / 60) * HOUR_HEIGHT + 2,
                          height: Math.max(28, (dropPreview.heightMinutes / 60) * HOUR_HEIGHT - 4),
                          borderRadius: '4px',
                          border: '1px dashed',
                          borderColor: 'primary.main',
                          bgcolor: alpha(theme.palette.primary.main, 0.1),
                          color: 'primary.dark',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          px: 1,
                          zIndex: 3,
                          pointerEvents: 'none',
                        }}
                      >
                        <Typography variant="caption" fontWeight={600} noWrap>
                          {dropPreview.slot.debut} – {dropPreview.slot.fin}
                        </Typography>
                      </Box>
                    )}

                    {positioned.map(({ session, topMinutes, heightMinutes, lane, laneCount }) => {
                      const active = dragging?.id === session.id;
                      // Brouillons : modification libre. Séances publiées : déplacement contrôlé + notification.
                      const draggable =
                        canEdit &&
                        (session.statut === 'brouillon' ||
                          ((session.statut === 'publiee' || session.statut === 'rattrapage') && !session.appelClosAt));
                      const accent = statusAccent(session.statut, theme.palette.primary.main);
                      const background =
                        session.statut === 'brouillon'
                          ? alpha(theme.palette.warning.main, 0.06)
                          : session.statut === 'rattrapage'
                            ? alpha(theme.palette.secondary.main, 0.05)
                            : session.statut === 'annulee'
                              ? alpha(theme.palette.error.main, 0.05)
                              : alpha(theme.palette.primary.main, 0.04);
                      const laneWidth = 100 / laneCount;
                      const top = ((topMinutes - bounds.start) / 60) * HOUR_HEIGHT + 2;
                      const height = Math.max(30, (heightMinutes / 60) * HOUR_HEIGHT - 4);
                      const compact = height < 68;

                      return (
                        <Box
                          key={session.id}
                          role="button"
                          tabIndex={0}
                          aria-label={buildSessionAriaLabel(session, tr)}
                          title={`${session.moduleIntitule} · ${session.creneau.debut}–${session.creneau.fin}`}
                          draggable={draggable}
                          onDragStart={(event) => draggable && handleDragStart(event, session)}
                          onDragEnd={clearDrag}
                          onClick={() => openSession(session)}
                          onKeyDown={(event) => handleCardKeyDown(event, session)}
                          sx={{
                            position: 'absolute',
                            top,
                            left: `calc(${lane * laneWidth}% + 4px)`,
                            width: `calc(${laneWidth}% - 8px)`,
                            height,
                            zIndex: active ? 2 : 1,
                            p: compact ? 0.55 : 0.8,
                            border: '1px solid',
                            borderColor:
                              session.statut === 'brouillon'
                                ? alpha(theme.palette.warning.main, 0.34)
                                : alpha(accent, 0.26),
                            borderLeft: `3px solid ${accent}`,
                            borderRadius: '4px',
                            bgcolor: background,
                            overflow: 'hidden',
                            cursor: draggable ? 'grab' : 'pointer',
                            opacity: active ? 0.35 : session.statut === 'annulee' ? 0.72 : 1,
                            transition: 'border-color 120ms ease, background-color 120ms ease',
                            '&:hover': {
                              borderColor: alpha(accent, 0.5),
                              backgroundColor: alpha(accent, 0.07),
                            },
                            '&:focus-visible': {
                              outline: `2px solid ${accent}`,
                              outlineOffset: 2,
                            },
                            '&:active': draggable ? { cursor: 'grabbing' } : undefined,
                          }}
                        >
                          <Stack direction="row" alignItems="center" spacing={0.5} sx={{ minWidth: 0 }}>
                            <Typography
                              component="span"
                              variant="caption"
                              sx={{
                                fontWeight: 700,
                                color: accent,
                                fontVariantNumeric: 'tabular-nums',
                                whiteSpace: 'nowrap',
                                fontSize: 11,
                              }}
                            >
                              {session.creneau.debut}
                            </Typography>
                            <Box sx={{ flex: 1, minWidth: 0 }} />
                            {draggable && (
                              <Tooltip
                                title={tr(
                                  session.statut === 'brouillon'
                                    ? 'Glisser pour déplacer ce brouillon'
                                    : 'Glisser pour déplacer cette séance publiée (les concernés sont notifiés)',
                                )}
                                enterDelay={600}
                              >
                                <DragIndicatorIcon
                                  sx={{ fontSize: 15, color: alpha(accent, 0.7), flexShrink: 0 }}
                                />
                              </Tooltip>
                            )}
                          </Stack>
                          <Typography
                            sx={{
                              mt: compact ? 0 : 0.15,
                              fontWeight: 600,
                              fontSize: compact ? 11.5 : 12.5,
                              lineHeight: 1.25,
                              color: 'text.primary',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {session.moduleIntitule}
                          </Typography>
                          {!compact && (
                            <>
                              <Typography
                                variant="caption"
                                sx={{
                                  display: 'block',
                                  mt: 0.2,
                                  color: 'text.secondary',
                                  fontSize: 11,
                                  lineHeight: 1.3,
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {session.type} · {session.groupeLibelle} · {session.salleCode}
                              </Typography>
                              <Typography
                                variant="caption"
                                sx={{
                                  display: 'block',
                                  color: alpha(theme.palette.text.secondary, 0.85),
                                  fontSize: 10.5,
                                  lineHeight: 1.3,
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {session.enseignantNom}
                                {session.enseignantAbsent ? ` · ${tr(session.enseignantAbsent === 'presume' ? 'absent présumé' : 'absent')}` : ''}
                              </Typography>
                            </>
                          )}
                        </Box>
                      );
                    })}
                  </Box>
                );
              })}
            </Box>
          </Box>
        </Box>
      </Box>
      ) : (
        <Box className="timetable-calendar-mobile">
          <Box
            sx={{
              border: '1px solid',
              borderColor: 'divider',
              borderRadius: '8px',
              bgcolor: 'background.paper',
              overflow: 'hidden',
            }}
          >
            <Box
              sx={{
                px: 1.5,
                pt: 1.5,
                pb: 1,
                borderBottom: '1px solid',
                borderColor: 'divider',
              }}
            >
              <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1.25 }}>
                <Box>
                  <Typography variant="overline" color="text.secondary" sx={{ display: 'block' }}>
                    {tr('Agenda')}
                  </Typography>
                  <Typography variant="h3">{tr('Ma semaine')}</Typography>
                </Box>
                <Chip label={`${sessions.length} séance(s)`} size="small" variant="outlined" />
              </Stack>
              <Box
                role="tablist"
                aria-label={tr('Choisir un jour')}
                sx={{
                  display: 'grid',
                  gridTemplateColumns: `repeat(${Math.max(1, dayMeta.length)}, minmax(0, 1fr))`,
                  gap: 0.5,
                  pb: 0.5,
                }}
              >
                {dayMeta.map((day) => {
                  const selectedDay = day.iso === mobileDay;
                  return (
                    <Box
                      key={day.iso}
                      role="tab"
                      aria-selected={selectedDay}
                      tabIndex={0}
                      onClick={() => setMobileDay(day.iso)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          setMobileDay(day.iso);
                        }
                      }}
                      sx={{
                        minWidth: 0,
                        py: 0.75,
                        px: 0.25,
                        borderRadius: '4px',
                        textAlign: 'center',
                        cursor: 'pointer',
                        border: '1px solid',
                        borderColor: selectedDay ? 'transparent' : 'divider',
                        bgcolor: selectedDay ? 'primary.main' : '#fff',
                        color: selectedDay ? '#fff' : 'text.primary',
                        transition: 'background-color 120ms ease',
                        '&:focus-visible': {
                          outline: `2px solid ${theme.palette.secondary.main}`,
                          outlineOffset: 2,
                        },
                      }}
                    >
                      <Typography
                        variant="caption"
                        sx={{
                          display: 'block',
                          textTransform: 'uppercase',
                          fontWeight: 700,
                          letterSpacing: '0.04em',
                          fontSize: 8.5,
                          lineHeight: 1.4,
                          color: selectedDay ? alpha('#fff', 0.8) : 'text.secondary',
                        }}
                      >
                        {day.weekday.slice(0, 3)}
                      </Typography>
                      <Typography sx={{ fontWeight: 700, fontSize: 15, lineHeight: 1.25 }}>
                        {day.dayNumber}
                      </Typography>
                      <Box
                        sx={{
                          mx: 'auto',
                          mt: 0.4,
                          width: 5,
                          height: 5,
                          borderRadius: '50%',
                          bgcolor: selectedDay
                            ? day.isToday
                              ? 'secondary.light'
                              : alpha('#fff', 0.6)
                            : day.count
                              ? 'primary.main'
                              : 'transparent',
                        }}
                      />
                    </Box>
                  );
                })}
              </Box>
            </Box>
            <Box sx={{ p: 1.5 }}>
              <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1} sx={{ mb: 1.25 }}>
                <Typography variant="h3" sx={{ textTransform: 'capitalize' }}>
                  {mobileDayMeta ? formatLongDate(mobileDay, locale) : ''}
                </Typography>
                <Chip
                  size="small"
                  label={`${mobileDaySessions.length}`}
                  color={mobileDaySessions.length ? 'primary' : 'default'}
                  variant={mobileDaySessions.length ? 'filled' : 'outlined'}
                />
              </Stack>
              {mobileDaySessions.length === 0 ? (
                <Box sx={{ py: 4, textAlign: 'center' }}>
                  <CalendarMonthIcon sx={{ fontSize: 34, color: 'text.disabled', mb: 1 }} />
                  <Typography variant="body2" color="text.secondary">
                    {tr('Aucune séance ce jour.')}
                  </Typography>
                </Box>
              ) : (
                <Stack spacing={1.25}>
                  {mobileDaySessions.map((session) => {
                    const accent = statusAccent(session.statut, theme.palette.primary.main);
                    const background =
                      session.statut === 'brouillon'
                        ? alpha(theme.palette.warning.main, 0.06)
                        : session.statut === 'rattrapage'
                          ? alpha(theme.palette.secondary.main, 0.05)
                          : session.statut === 'annulee'
                            ? alpha(theme.palette.error.main, 0.05)
                            : alpha(theme.palette.primary.main, 0.04);
                    return (
                      <Box
                        key={session.id}
                        role="button"
                        tabIndex={0}
                        aria-label={buildSessionAriaLabel(session, tr)}
                        onClick={() => openSession(session)}
                        onKeyDown={(event) => handleCardKeyDown(event, session)}
                        sx={{
                          p: 1.4,
                          borderRadius: '4px',
                          border: '1px solid',
                          borderColor: alpha(accent, 0.22),
                          borderLeft: `3px solid ${accent}`,
                          bgcolor: background,
                          cursor: 'pointer',
                          opacity: session.statut === 'annulee' ? 0.75 : 1,
                          '&:focus-visible': { outline: `2px solid ${accent}`, outlineOffset: 2 },
                        }}
                      >
                        <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
                          <Box sx={{ minWidth: 0, flex: 1 }}>
                            <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap>
                              <Typography
                                variant="caption"
                                sx={{
                                  fontWeight: 700,
                                  color: accent,
                                  fontVariantNumeric: 'tabular-nums',
                                  fontSize: 11,
                                }}
                              >
                                {session.creneau.debut} – {session.creneau.fin}
                              </Typography>
                              <StatusChip value={session.statut} />
                            </Stack>
                            <Typography fontWeight={600} sx={{ mt: 0.4, lineHeight: 1.3 }}>
                              {session.moduleIntitule}
                            </Typography>
                            <Typography
                              variant="caption"
                              color="text.secondary"
                              sx={{ display: 'block', mt: 0.25 }}
                            >
                              {session.type} · {session.groupeLibelle} · {session.salleCode}
                            </Typography>
                            <Stack
                              direction="row"
                              spacing={0.5}
                              alignItems="center"
                              sx={{ mt: 0.4, color: 'text.secondary' }}
                            >
                              <PersonOutlineIcon sx={{ fontSize: 13 }} />
                              <Typography variant="caption" noWrap>
                                {session.enseignantNom}
                                {session.enseignantAbsent ? ` · ${tr(session.enseignantAbsent === 'presume' ? 'absent présumé' : 'absent')}` : ''}
                              </Typography>
                            </Stack>
                          </Box>
                          <Tooltip title={tr('Voir le détail')}>
                            <VisibilityIcon sx={{ fontSize: 18, color: alpha(accent, 0.7), flexShrink: 0 }} />
                          </Tooltip>
                        </Stack>
                      </Box>
                    );
                  })}
                </Stack>
              )}
            </Box>
          </Box>
        </Box>
      )}

      {canEdit && isDesktop && (
        <Alert severity="info" icon={false} sx={{ mt: 1.5 }} className="no-print">
          <Typography variant="body2">
            <strong>{tr('Glissez-déposez')}</strong> {tr('une séance pour la déplacer dans la semaine. Un brouillon est modifié directement ; une séance publiée est revérifiée (conflits, grille, calendrier) puis l’enseignant et les étudiants concernés sont notifiés.')}
          </Typography>
        </Alert>
      )}
      {canEdit && !isDesktop && (
        <Alert severity="info" icon={false} sx={{ mt: 1.5 }} className="no-print">
          <Typography variant="body2">
            {tr('Appuyez sur un brouillon pour l’ouvrir et le modifier. La vue agenda remplace la grille pour éviter tout défilement horizontal sur mobile.')}
          </Typography>
        </Alert>
      )}

      <Dialog open={Boolean(selected)} onClose={() => setSelected(null)} fullWidth maxWidth="sm">
        {selected && (
          <>
            <DialogTitle>
              <Stack direction="row" spacing={1} alignItems="flex-start" justifyContent="space-between">
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="h3" sx={{ lineHeight: 1.25 }}>
                    {selected.moduleIntitule}
                  </Typography>
                  <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap sx={{ mt: 0.75 }}>
                    <Chip
                      label={selected.type === 'CM' ? tr('CM · Section') : selected.type}
                      size="small"
                      color="secondary"
                      variant="outlined"
                    />
                    <Chip label={selected.groupeLibelle} size="small" variant="outlined" />
                    {selected.isWeekly && (
                      <Chip
                        icon={<RepeatIcon />}
                        label={tr('Hebdomadaire')}
                        size="small"
                        color="primary"
                        variant="outlined"
                      />
                    )}
                    <StatusChip value={selected.statut} />
                    {selected.enseignantAbsent && (
                      <Chip
                        size="small"
                        color="warning"
                        label={tr(selected.enseignantAbsent === 'presume' ? 'Enseignant absent présumé' : 'Enseignant absent')}
                      />
                    )}
                  </Stack>
                </Box>
              </Stack>
            </DialogTitle>
            <DialogContent dividers>
              <Stack spacing={1.5}>
                <Stack direction="row" spacing={1.25} alignItems="center">
                  <CalendarMonthIcon fontSize="small" color="primary" />
                  <Box>
                    <Typography variant="caption" color="text.secondary">
                      {tr('Date')}
                    </Typography>
                    <Typography fontWeight={600} sx={{ textTransform: 'capitalize' }}>
                      {formatLongDate(selected.jour, locale)}
                    </Typography>
                  </Box>
                </Stack>
                <Stack direction="row" spacing={1.25} alignItems="center">
                  <AccessTimeIcon fontSize="small" color="primary" />
                  <Box>
                    <Typography variant="caption" color="text.secondary">
                      {tr('Créneau')}
                    </Typography>
                    <Typography fontWeight={600}>
                      {selected.creneau.debut} – {selected.creneau.fin}
                    </Typography>
                  </Box>
                </Stack>
                <Stack direction="row" spacing={1.25} alignItems="center">
                  <PersonOutlineIcon fontSize="small" color="primary" />
                  <Box>
                    <Typography variant="caption" color="text.secondary">
                      {tr('Enseignant')}
                    </Typography>
                    <Typography fontWeight={600}>{selected.enseignantNom}</Typography>
                  </Box>
                </Stack>
                <Stack direction="row" spacing={1.25} alignItems="center">
                  <PlaceOutlinedIcon fontSize="small" color="primary" />
                  <Box>
                    <Typography variant="caption" color="text.secondary">
                      {tr('Salle')}
                    </Typography>
                    <Typography fontWeight={600}>{selected.salleLibelle}</Typography>
                  </Box>
                </Stack>
                <Divider />
                <Typography variant="caption" color="text.secondary">
                  {selected.departement} · {selected.faculte} · {tr('Semestre')} {selected.semestre}
                </Typography>
              </Stack>
            </DialogContent>
            <DialogActions sx={{ px: 3, py: 2, flexWrap: 'wrap', gap: 1 }}>
              <Button onClick={() => setSelected(null)}>{tr('Fermer')}</Button>
              {canEditDraft && onDeleteDraft && (
                <Button
                  variant="outlined"
                  color="error"
                  startIcon={<DeleteOutlineIcon />}
                  onClick={() => {
                    const session = selected;
                    setSelected(null);
                    onDeleteDraft(session);
                  }}
                >
                  {tr('Supprimer le brouillon')}
                </Button>
              )}
              {canEditDraft && (
                <Button
                  variant="contained"
                  startIcon={<EditIcon />}
                  onClick={() => {
                    const session = selected;
                    setSelected(null);
                    onEditDraft(session);
                  }}
                >
                  {tr('Modifier le brouillon')}
                </Button>
              )}
              {canProposeRattrapage && (
                <Button
                  variant="outlined"
                  color="warning"
                  startIcon={<EventRepeatIcon />}
                  onClick={() => {
                    const session = selected;
                    setSelected(null);
                    onProposeRattrapage(session);
                  }}
                >
                  {tr('Proposer un rattrapage')}
                </Button>
              )}
              {canCall && (
                <Button
                  component={RouterLink}
                  to={`/seances/${selected.id}/appel`}
                  variant="contained"
                  onClick={() => setSelected(null)}
                >
                  {tr('Faire l’appel')}
                </Button>
              )}
              {(canInspectRoster || canInspectAttendance) && (
                <Button
                  component={RouterLink}
                  to={`/seances/${selected.id}/appel`}
                  variant="outlined"
                  startIcon={<VisibilityIcon />}
                  onClick={() => setSelected(null)}
                >
                  {tr('Consulter')}
                </Button>
              )}
            </DialogActions>
          </>
        )}
      </Dialog>
    </>
  );
}
