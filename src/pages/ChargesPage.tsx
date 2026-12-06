import { useCallback, useEffect, useMemo, useState } from 'react';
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
import Stack from '@mui/material/Stack';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import type { Session, SessionType } from '../../shared/types';
import { apiFetch } from '../api';
import { useAuth } from '../auth/AuthProvider';
import { PageHeader } from '../components/PageHeader';
import { LiveBadge } from '../components/LiveBadge';
import { ResponsiveList } from '../components/ResponsiveList';
import { BarChart, ChartHeader, StatCard, chartPalette } from '../components/charts';
import { useRealtimeTableSync } from '../hooks/useRealtimeTableSync';
import { useI18n } from '../i18n';

interface TeacherLoad {
  enseignantId: string;
  nom: string;
  grade: string | null;
  departement: string;
  heuresHebdo: number;
  parType: Record<SessionType, number>;
  heuresBase: number;
  chargeReference: number;
  heuresComplementaires: number;
  surcharge: boolean;
  sousCharge: boolean;
  nbSeances: number;
  seances: Session[];
}

interface LoadsResponse {
  semaine: string;
  departements: string[];
  departementsDisponibles: string[];
  charges: TeacherLoad[];
}

type Filter = 'tous' | 'surcharge' | 'sous';
const shortDept = (d: string) => d.replace(/^Département (d'|de |des )?/i, '');
const TYPE_COLORS: Record<SessionType, string> = { CM: chartPalette.navy, TD: chartPalette.azure, TP: chartPalette.green };

function TeacherTimetable({ load, onClose }: { load: TeacherLoad; onClose: () => void }) {
  const { tr, lang } = useI18n();
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const locale = lang === 'ar' ? 'ar-DZ' : lang === 'en' ? 'en-US' : 'fr-FR';
  const byDay = useMemo(() => {
    const map = new Map<string, Session[]>();
    for (const s of load.seances) map.set(s.jour, [...(map.get(s.jour) || []), s]);
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [load.seances]);

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md" fullScreen={fullScreen}>
      <DialogTitle>
        {load.nom}
        <Typography color="text.secondary" sx={{ fontSize: '0.9rem' }}>
          {load.grade || tr('Grade non renseigné')} — {load.heuresHebdo} h {tr('par semaine')}, {load.heuresBase} h {tr('de base')} / {load.chargeReference} h {tr('de référence')}
        </Typography>
      </DialogTitle>
      <DialogContent dividers>
        {load.surcharge && (
          <Alert severity="warning" sx={{ mb: 2 }}>
            {load.heuresComplementaires} h {tr('complémentaires par semaine au-delà de la charge de référence.')}
          </Alert>
        )}
        {!byDay.length ? (
          <Typography color="text.secondary">{tr('Aucune séance cette semaine.')}</Typography>
        ) : (
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: `repeat(${Math.min(5, byDay.length)}, 1fr)` }, gap: 1.5 }}>
            {byDay.map(([jour, list]) => (
              <Box key={jour}>
                <Typography sx={{ fontWeight: 600, mb: 1, textTransform: 'capitalize' }}>
                  {new Date(`${jour}T12:00:00`).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'short' })}
                </Typography>
                <Stack spacing={1}>
                  {list.map((s) => (
                    <Box key={s.id} sx={{ borderInlineStart: `4px solid ${TYPE_COLORS[s.type]}`, bgcolor: 'action.hover', borderRadius: 1, p: 1.25 }}>
                      <Typography sx={{ fontSize: '0.8rem', color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>
                        {s.creneau.debut}–{s.creneau.fin} · {s.type}
                      </Typography>
                      <Typography sx={{ fontWeight: 600, fontSize: '0.9rem' }}>{s.moduleIntitule}</Typography>
                      <Typography sx={{ fontSize: '0.82rem' }}>{s.groupeLibelle} — {s.salleCode}</Typography>
                    </Box>
                  ))}
                </Stack>
              </Box>
            ))}
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} variant="contained">{tr('Fermer')}</Button>
      </DialogActions>
    </Dialog>
  );
}

export function ChargesPage() {
  const { role } = useAuth();
  const { tr, lang } = useI18n();
  const locale = lang === 'ar' ? 'ar-DZ' : lang === 'en' ? 'en-US' : 'fr-FR';
  const [departement, setDepartement] = useState('');
  const [data, setData] = useState<LoadsResponse | null>(null);
  const [filter, setFilter] = useState<Filter>('tous');
  const [selected, setSelected] = useState<TeacherLoad | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const query = departement ? `?departement=${encodeURIComponent(departement)}` : '';
      setData(await apiFetch<LoadsResponse>(`/stats/charges${query}`));
      setUpdatedAt(new Date());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Charges indisponibles.'));
    } finally {
      setRefreshing(false);
    }
  }, [departement, tr]);

  useEffect(() => {
    void load();
  }, [load]);
  useRealtimeTableSync(['seances', 'users', 'ponderations', 'charges_reference'], () => void load(), true, 1000);

  const charges = data?.charges || [];
  const shown = charges.filter((c) => (filter === 'surcharge' ? c.surcharge : filter === 'sous' ? c.sousCharge : true));
  const overloaded = charges.filter((c) => c.surcharge);
  const totalExtra = Math.round(overloaded.reduce((n, c) => n + c.heuresComplementaires, 0) * 10) / 10;
  const multiDept = (data?.departements.length || 0) > 1;

  return (
    <>
      <PageHeader
        title="Charges des enseignants"
        subtitle="Heures réellement programmées dans l’emploi du temps, pondérées (CM, TD, TP) et comparées à la charge de référence de chaque grade."
        actions={<LiveBadge updatedAt={updatedAt} refreshing={refreshing} />}
      />

      {(role === 'N2' || role === 'N3') && data && (
        <Stack direction="row" spacing={1} sx={{ mb: 2.5, overflowX: 'auto', pb: 0.5 }}>
          <Chip label={tr('Tous les départements')} color={!departement ? 'primary' : 'default'} variant={!departement ? 'filled' : 'outlined'} onClick={() => setDepartement('')} sx={{ minHeight: 40 }} />
          {data.departementsDisponibles.map((d) => (
            <Chip key={d} label={shortDept(d)} color={departement === d ? 'primary' : 'default'} variant={departement === d ? 'filled' : 'outlined'} onClick={() => setDepartement(d)} sx={{ minHeight: 40 }} />
          ))}
        </Stack>
      )}

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {!data ? (
        <Box sx={{ display: 'grid', placeItems: 'center', py: 8 }}><CircularProgress aria-label={tr('Chargement')} /></Box>
      ) : (
        <>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' }, gap: 2, mb: 2 }}>
            <StatCard label={tr('Enseignants')} value={charges.length} helper={`${tr('Semaine du')} ${new Date(`${data.semaine}T12:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'long' })}`} />
            <StatCard label={tr('En surcharge')} value={overloaded.length} accent={overloaded.length ? chartPalette.red : undefined} helper={tr('au-delà de la référence')} />
            <StatCard label={tr('Heures complémentaires')} value={`${totalExtra} h`} helper={tr('par semaine')} />
            <StatCard label={tr('Sous-chargés')} value={charges.filter((c) => c.sousCharge).length} helper={tr('moins de la moitié de la référence')} />
          </Box>

          <Card sx={{ mb: 2 }}>
            <CardContent>
              <ChartHeader
                title={tr('Heures de base par enseignant')}
                subtitle={tr('Pointillés : charge de référence du grade de l’enseignant (RG-18). Survolez une barre pour le détail.')}
              />
              <BarChart
                height={240}
                data={shown.map((c) => ({
                  label: c.nom.replace(/^(Dr\.|Pr\.|M\.|Mme)\s+/, '').split(' ').slice(-1)[0],
                  value: c.heuresBase,
                  marker: c.chargeReference,
                  // Rouge : au-dessus de la référence ; vert : jusqu'à la référence ; orange : moins de la moitié.
                  color: c.heuresBase > c.chargeReference ? chartPalette.red : c.sousCharge ? chartPalette.amber : chartPalette.green,
                  hint: `${c.nom}${c.grade ? ` (${c.grade})` : ''} : ${c.heuresBase} h ${tr('de base')} / ${c.chargeReference} h ${tr('de référence')}${c.heuresBase > c.chargeReference ? ` → +${c.heuresComplementaires} h ${tr('complémentaires')}` : ''}`,
                }))}
                unit=" h"
              />
              <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap sx={{ mt: 1.5 }}>
                {[
                  { color: chartPalette.green, label: tr('Jusqu’à la référence') },
                  { color: chartPalette.red, label: tr('Au-delà (heures complémentaires)') },
                  { color: chartPalette.amber, label: tr('Moins de la moitié (sous-charge)') },
                ].map((l) => (
                  <Stack key={l.label} direction="row" spacing={0.75} alignItems="center">
                    <Box sx={{ width: 12, height: 12, borderRadius: '2px', bgcolor: l.color }} />
                    <Typography sx={{ fontSize: '0.8rem' }} color="text.secondary">{l.label}</Typography>
                  </Stack>
                ))}
                <Stack direction="row" spacing={0.75} alignItems="center">
                  <Box sx={{ width: 16, borderTop: '2px dashed', borderColor: 'text.primary' }} />
                  <Typography sx={{ fontSize: '0.8rem' }} color="text.secondary">{tr('Charge de référence')}</Typography>
                </Stack>
              </Stack>
            </CardContent>
          </Card>

          <Card>
            <CardContent>
              <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={1.5} sx={{ mb: 2 }}>
                <Box>
                  <Typography variant="h3">{tr('Détail')}</Typography>
                  <Typography color="text.secondary" sx={{ fontSize: '0.85rem' }}>{tr('Touchez un enseignant pour voir son emploi du temps de la semaine.')}</Typography>
                </Box>
                <ToggleButtonGroup exclusive size="small" value={filter} onChange={(_, v: Filter | null) => v && setFilter(v)} aria-label={tr('Filtrer')}>
                  <ToggleButton value="tous">{tr('Tous')}</ToggleButton>
                  <ToggleButton value="surcharge">{tr('Surcharge')}</ToggleButton>
                  <ToggleButton value="sous">{tr('Sous-charge')}</ToggleButton>
                </ToggleButtonGroup>
              </Stack>
              <ResponsiveList
                rows={shown}
                getKey={(c) => c.enseignantId}
                onRowClick={setSelected}
                empty={tr('Aucun enseignant dans cette catégorie.')}
                columns={[
                  { key: 'nom', label: tr('Enseignant'), primary: true, render: (c) => c.nom },
                  ...(multiDept ? [{ key: 'dept', label: tr('Département'), render: (c: TeacherLoad) => shortDept(c.departement) }] : []),
                  { key: 'grade', label: tr('Grade'), render: (c) => c.grade || '—' },
                  { key: 'types', label: tr('CM / TD / TP'), render: (c) => `${c.parType.CM} / ${c.parType.TD} / ${c.parType.TP} h` },
                  { key: 'hebdo', label: tr('h / semaine'), align: 'right', render: (c) => `${c.heuresHebdo} h` },
                  { key: 'base', label: tr('Heures de base'), align: 'right', render: (c) => `${c.heuresBase} h` },
                  { key: 'ref', label: tr('Référence'), align: 'right', render: (c) => `${c.chargeReference} h` },
                  {
                    key: 'etat',
                    label: tr('État'),
                    render: (c) =>
                      c.surcharge ? (
                        <Chip size="small" color="error" label={`+${c.heuresComplementaires} h`} />
                      ) : c.sousCharge ? (
                        <Chip size="small" color="warning" variant="outlined" label={tr('Sous-charge')} />
                      ) : (
                        <Chip size="small" color="success" variant="outlined" label={tr('Conforme')} />
                      ),
                  },
                ]}
              />
            </CardContent>
          </Card>
        </>
      )}
      {selected && <TeacherTimetable load={selected} onClose={() => setSelected(null)} />}
    </>
  );
}
