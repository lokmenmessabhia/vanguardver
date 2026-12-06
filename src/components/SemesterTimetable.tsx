import { useMemo } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import type { Session } from '../../shared/types';
import { sundayOfIso } from '../../shared/timetable';
import { formatShortDate, parseIso, weekLabel } from '../utils/date';
import { StatusChip } from './StatusChip';
import { useI18n } from '../i18n';

interface SemesterWeek {
  start: string;
  sessions: Session[];
}

function buildWeeks(sessions: Session[]): SemesterWeek[] {
  const groups = new Map<string, Session[]>();
  for (const session of sessions) {
    const start = sundayOfIso(session.jour);
    const list = groups.get(start) || [];
    list.push(session);
    groups.set(start, list);
  }

  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([start, list]) => ({
      start,
      sessions: list.sort((a, b) => {
        if (a.jour !== b.jour) return a.jour.localeCompare(b.jour);
        return a.creneau.debut.localeCompare(b.creneau.debut);
      }),
    }));
}

export function SemesterTimetable({
  sessions,
  onOpenWeek,
}: {
  sessions: Session[];
  onOpenWeek: (weekStart: string) => void;
}) {
  const { lang, tr } = useI18n();
  const locale = lang === 'ar' ? 'ar-DZ' : lang === 'en' ? 'en-US' : 'fr-FR';
  const weeks = useMemo(() => buildWeeks(sessions), [sessions]);
  const firstDay = sessions.reduce<string | null>(
    (min, session) => (!min || session.jour < min ? session.jour : min),
    null,
  );
  const lastDay = sessions.reduce<string | null>(
    (max, session) => (!max || session.jour > max ? session.jour : max),
    null,
  );

  return (
    <Card>
      <CardContent sx={{ pb: 0 }}>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={1}
          alignItems={{ xs: 'flex-start', sm: 'flex-end' }}
          justifyContent="space-between"
          sx={{ mb: 2 }}
        >
          <Box>
            <Typography variant="h2">{tr('Emploi du temps du semestre')}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              {sessions.length} {tr('séance(s)')} · {weeks.length} {tr('semaine(s)')}
              {firstDay && lastDay
                ? ` · ${tr('du')} ${formatShortDate(firstDay, locale)} ${tr('au')} ${formatShortDate(lastDay, locale)}`
                : ''}
            </Typography>
          </Box>
          <Typography variant="caption" color="text.secondary">
            {tr('Ouvrez une semaine pour modifier une séance ou proposer un rattrapage.')}
          </Typography>
        </Stack>
      </CardContent>

      <TableContainer>
        <Table size="small" aria-label={tr('Emploi du temps du semestre')}>
          <TableHead>
            <TableRow>
              <TableCell>{tr('Date')}</TableCell>
              <TableCell>{tr('Horaire')}</TableCell>
              <TableCell>{tr('Module')}</TableCell>
              <TableCell>{tr('Type')}</TableCell>
              <TableCell>{tr('Groupe')}</TableCell>
              <TableCell sx={{ display: { xs: 'none', lg: 'table-cell' } }}>{tr('Enseignant')}</TableCell>
              <TableCell sx={{ display: { xs: 'none', md: 'table-cell' } }}>{tr('Salle')}</TableCell>
              <TableCell align="right">{tr('Statut')}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {weeks.map((week) => (
              <SemesterWeekRows key={week.start} week={week} onOpenWeek={onOpenWeek} />
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </Card>
  );
}

function SemesterWeekRows({
  week,
  onOpenWeek,
}: {
  week: SemesterWeek;
  onOpenWeek: (weekStart: string) => void;
}) {
  const { lang, tr } = useI18n();
  const locale = lang === 'ar' ? 'ar-DZ' : lang === 'en' ? 'en-US' : 'fr-FR';
  return (
    <>
      <TableRow>
        <TableCell
          colSpan={8}
          sx={{
            backgroundColor: '#F7F9FB',
            borderTop: '1px solid',
            borderBottom: '1px solid',
            borderColor: 'divider',
            py: 1,
          }}
        >
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={{ xs: 0.5, sm: 1.5 }}
            alignItems={{ xs: 'flex-start', sm: 'center' }}
            justifyContent="space-between"
          >
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
                {tr('Semaine du')} {weekLabel(parseIso(week.start), locale)}
              </Typography>
              <Chip label={`${week.sessions.length} ${tr('séance(s)')}`} size="small" variant="outlined" />
            </Stack>
            <Button size="small" onClick={() => onOpenWeek(week.start)}>
              {tr('Voir la semaine')}
            </Button>
          </Stack>
        </TableCell>
      </TableRow>
      {week.sessions.map((session) => (
        <TableRow key={session.id} hover>
          <TableCell sx={{ whiteSpace: 'nowrap', textTransform: 'capitalize' }}>
            {formatShortDate(session.jour, locale)}
          </TableCell>
          <TableCell sx={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
            {session.creneau.debut} – {session.creneau.fin}
          </TableCell>
          <TableCell>
            <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap title={session.moduleIntitule}>
              {session.moduleIntitule}
            </Typography>
          </TableCell>
          <TableCell>{session.type}</TableCell>
          <TableCell sx={{ maxWidth: 220 }}>
            <Typography variant="body2" noWrap title={session.groupeLibelle}>
              {session.groupeLibelle}
            </Typography>
          </TableCell>
          <TableCell sx={{ display: { xs: 'none', lg: 'table-cell' }, whiteSpace: 'nowrap' }}>
            {session.enseignantNom}
          </TableCell>
          <TableCell sx={{ display: { xs: 'none', md: 'table-cell' }, whiteSpace: 'nowrap' }}>
            {session.salleLibelle}
          </TableCell>
          <TableCell align="right">
            <StatusChip value={session.statut} />
          </TableCell>
        </TableRow>
      ))}
    </>
  );
}
