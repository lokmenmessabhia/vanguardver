import { useCallback, useEffect, useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Tab from '@mui/material/Tab';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Tabs from '@mui/material/Tabs';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import type {
  CalendrierPeriode,
  CalendrierPeriodeType,
  ChargeReference,
  DepartmentSettings,
  GrilleType,
  Module,
  Room,
  SalleAttribution,
  TimeSlot,
} from '../../shared/types';
import { apiFetch } from '../api';
import { useAuth } from '../auth/AuthProvider';
import { PageHeader } from '../components/PageHeader';
import { useI18n } from '../i18n';

type TabKey = 'grille' | 'charges' | 'modules' | 'salles' | 'calendrier';

const PERIOD_LABELS: Record<CalendrierPeriodeType, string> = {
  semestre: 'Semestre',
  ferie: 'Jour férié',
  vacances: 'Vacances',
  ramadan: 'Ramadan',
  examens: 'Examens',
};

function errorText(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

// ---------------------------------------------------------------------------
// Grille horaire (RG-02)
// ---------------------------------------------------------------------------

function GrilleEditor({
  type,
  initialSlots,
  initialPause,
  onSaved,
}: {
  type: GrilleType;
  initialSlots: TimeSlot[];
  initialPause: TimeSlot | null;
  onSaved: (message: string) => void;
}) {
  const { tr } = useI18n();
  const [slots, setSlots] = useState<TimeSlot[]>(initialSlots);
  const [pauseEnabled, setPauseEnabled] = useState(Boolean(initialPause));
  const [pause, setPause] = useState<TimeSlot>(initialPause || { debut: '12:30', fin: '13:00' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSlots(initialSlots);
    setPauseEnabled(Boolean(initialPause));
    if (initialPause) setPause(initialPause);
  }, [initialSlots, initialPause]);

  function updateSlot(index: number, patch: Partial<TimeSlot>) {
    setSlots((current) => current.map((slot, i) => (i === index ? { ...slot, ...patch } : slot)));
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await apiFetch('/settings/grilles', {
        method: 'PUT',
        body: JSON.stringify({ type, creneaux: slots, pause: pauseEnabled ? pause : null }),
      });
      onSaved(type === 'normale' ? 'Grille normale enregistrée.' : 'Grille Ramadan enregistrée.');
    } catch (err) {
      setError(errorText(err, 'Enregistrement impossible.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card variant="outlined">
      <CardContent>
        <Typography variant="h3" sx={{ mb: 0.5 }}>
          {tr(type === 'normale' ? 'Grille normale' : 'Grille Ramadan')}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {tr(
            type === 'normale'
              ? 'Les séances ne peuvent être placées que sur ces créneaux.'
              : 'Même nombre de créneaux que la grille normale : chaque séance glisse sur le créneau de même rang pendant le Ramadan.',
          )}
        </Typography>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Stack spacing={1.25}>
          {slots.map((slot, index) => (
            <Stack key={index} direction="row" spacing={1} alignItems="center">
              <Typography sx={{ width: 84, color: 'text.secondary', fontSize: '0.85rem' }}>
                {tr('Créneau')} {index + 1}
              </Typography>
              <TextField
                type="time"
                size="small"
                value={slot.debut}
                onChange={(e) => updateSlot(index, { debut: e.target.value })}
                inputProps={{ 'aria-label': `${tr('Début du créneau')} ${index + 1}` }}
              />
              <TextField
                type="time"
                size="small"
                value={slot.fin}
                onChange={(e) => updateSlot(index, { fin: e.target.value })}
                inputProps={{ 'aria-label': `${tr('Fin du créneau')} ${index + 1}` }}
              />
              <IconButton color="error"
                aria-label={`${tr('Retirer le créneau')} ${index + 1}`}
                onClick={() => setSlots((current) => current.filter((_, i) => i !== index))}
              >
                <DeleteOutlineIcon fontSize="small" />
              </IconButton>
            </Stack>
          ))}
          <Box>
            <Button
              size="small"
              startIcon={<AddIcon />}
              onClick={() => {
                const last = slots[slots.length - 1];
                setSlots([...slots, last ? { debut: last.fin, fin: last.fin } : { debut: '08:30', fin: '10:00' }]);
              }}
            >
              {tr('Ajouter un créneau')}
            </Button>
          </Box>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <FormControlLabel
              control={<Switch checked={pauseEnabled} onChange={(e) => setPauseEnabled(e.target.checked)} />}
              label={tr('Pause')}
            />
            {pauseEnabled && (
              <>
                <TextField type="time" size="small" value={pause.debut} onChange={(e) => setPause({ ...pause, debut: e.target.value })} inputProps={{ 'aria-label': tr('Début de la pause') }} />
                <TextField type="time" size="small" value={pause.fin} onChange={(e) => setPause({ ...pause, fin: e.target.value })} inputProps={{ 'aria-label': tr('Fin de la pause') }} />
              </>
            )}
          </Stack>
        </Stack>
        <Box sx={{ mt: 2 }}>
          <Button variant="contained" onClick={() => void save()} disabled={saving || !slots.length}>
            {tr('Enregistrer la grille')}
          </Button>
        </Box>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Pondérations & charges de référence (RG-15 / RG-18)
// ---------------------------------------------------------------------------

function ChargesPanel({ settings, onSaved }: { settings: DepartmentSettings; onSaved: (message: string) => void }) {
  const { tr } = useI18n();
  const [coef, setCoef] = useState<Record<string, number>>({});
  const [charges, setCharges] = useState<ChargeReference[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setCoef(Object.fromEntries(settings.ponderations.map((p) => [p.type, p.coefficient])));
    setCharges(settings.charges);
  }, [settings]);

  async function savePonderations() {
    setError(null);
    try {
      await apiFetch('/settings/ponderations', {
        method: 'PUT',
        body: JSON.stringify({ CM: Number(coef.CM), TD: Number(coef.TD), TP: Number(coef.TP) }),
      });
      onSaved('Pondérations enregistrées.');
    } catch (err) {
      setError(errorText(err, 'Enregistrement impossible.'));
    }
  }

  async function saveCharges() {
    setError(null);
    try {
      await apiFetch('/settings/charges', {
        method: 'PUT',
        body: JSON.stringify({ charges: charges.map((c) => ({ grade: c.grade, volumeHebdo: Number(c.volumeHebdo) })) }),
      });
      onSaved('Charges de référence enregistrées.');
    } catch (err) {
      setError(errorText(err, 'Enregistrement impossible.'));
    }
  }

  return (
    <Stack spacing={2}>
      {error && <Alert severity="error">{error}</Alert>}
      <Card variant="outlined">
        <CardContent>
          <Typography variant="h3" sx={{ mb: 0.5 }}>{tr('Pondérations')}</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {tr('Volume hebdomadaire (RG-15) = (Nb CM + Nb TD × pondération TD + Nb TP × pondération TP) × 1,5 h.')}
          </Typography>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            {(['CM', 'TD', 'TP'] as const).map((type) => (
              <TextField
                key={type}
                label={`${type} (${tr('coefficient')})`}
                type="number"
                size="small"
                disabled={type === 'CM'}
                helperText={type === 'CM' ? tr('Fixé à 1 (RG-15)') : undefined}
                value={type === 'CM' ? 1 : coef[type] ?? ''}
                onChange={(e) => setCoef({ ...coef, [type]: Number(e.target.value) })}
                inputProps={{ min: 0.1, max: 5, step: 0.05 }}
              />
            ))}
            <Button variant="contained" onClick={() => void savePonderations()}>{tr('Enregistrer')}</Button>
          </Stack>
        </CardContent>
      </Card>
      <Card variant="outlined">
        <CardContent>
          <Typography variant="h3" sx={{ mb: 0.5 }}>{tr('Charge de référence par grade')}</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {tr('Heures de base hebdomadaires dues par grade. Au-delà, les heures sont comptées en heures complémentaires.')}
          </Typography>
          <Stack spacing={1}>
            {charges.map((charge, index) => (
              <Stack key={index} direction="row" spacing={1} alignItems="center">
                <TextField
                  size="small"
                  label={tr('Grade')}
                  value={charge.grade}
                  onChange={(e) => setCharges(charges.map((c, i) => (i === index ? { ...c, grade: e.target.value } : c)))}
                />
                <TextField
                  size="small"
                  type="number"
                  label={tr('Heures / semaine')}
                  value={charge.volumeHebdo}
                  onChange={(e) => setCharges(charges.map((c, i) => (i === index ? { ...c, volumeHebdo: Number(e.target.value) } : c)))}
                  inputProps={{ min: 0, max: 40, step: 0.5 }}
                  sx={{ width: 150 }}
                />
                <IconButton color="error" aria-label={`${tr('Retirer le grade')} ${charge.grade}`} onClick={() => setCharges(charges.filter((_, i) => i !== index))}>
                  <DeleteOutlineIcon fontSize="small" />
                </IconButton>
              </Stack>
            ))}
            <Stack direction="row" spacing={1}>
              <Button size="small" startIcon={<AddIcon />} onClick={() => setCharges([...charges, { departement: settings.departement, grade: '', volumeHebdo: 9 }])}>
                {tr('Ajouter un grade')}
              </Button>
              <Button variant="contained" size="small" onClick={() => void saveCharges()}>{tr('Enregistrer les charges')}</Button>
            </Stack>
          </Stack>
        </CardContent>
      </Card>
    </Stack>
  );
}

// ---------------------------------------------------------------------------
// Assiduité par module (RG-11 / RG-12)
// ---------------------------------------------------------------------------

function ModulesPanel({ onSaved }: { onSaved: (message: string) => void }) {
  const { tr } = useI18n();
  const { claims } = useAuth();
  const [modules, setModules] = useState<Module[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ modules: Module[] }>('/catalog')
      .then((data) => setModules(data.modules.filter((m) => m.departement === claims?.departement)))
      .catch((err) => setError(errorText(err, 'Modules indisponibles.')));
  }, [claims?.departement]);

  async function patch(mod: Module, change: Partial<Pick<Module, 'absencesComptees' | 'compterAbsencesCm' | 'seuilAbsences'>>) {
    setError(null);
    try {
      const updated = await apiFetch<Module>(`/modules/${mod.id}/attendance-settings`, {
        method: 'PATCH',
        body: JSON.stringify(change),
      });
      setModules((current) => current.map((m) => (m.id === mod.id ? updated : m)));
      onSaved(`${mod.intitule} : ${tr('paramètres d’assiduité enregistrés.')}`);
    } catch (err) {
      setError(errorText(err, 'Enregistrement impossible.'));
    }
  }

  return (
    <Card variant="outlined">
      <CardContent>
        <Typography variant="h3" sx={{ mb: 0.5 }}>{tr('Suivi d’assiduité par module')}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {tr('Une matière non comptée ne déclenche ni préavis ni alerte. Préavis à la dernière absence autorisée (le seuil), alerte au-delà.')}
        </Typography>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Box sx={{ overflowX: 'auto' }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>{tr('Module')}</TableCell>
                <TableCell>{tr('Niveau')}</TableCell>
                <TableCell>{tr('Absences comptées')}</TableCell>
                <TableCell>{tr('Compter les CM')}</TableCell>
                <TableCell>{tr('Seuil (absences injustifiées)')}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {modules.map((mod) => (
                <TableRow key={mod.id}>
                  <TableCell>{mod.intitule}</TableCell>
                  <TableCell>{mod.niveau}</TableCell>
                  <TableCell>
                    <Switch
                      checked={mod.absencesComptees}
                      onChange={(e) => void patch(mod, { absencesComptees: e.target.checked })}
                      inputProps={{ 'aria-label': `${tr('Absences comptées')} — ${mod.intitule}` }}
                    />
                  </TableCell>
                  <TableCell>
                    <Checkbox
                      checked={mod.compterAbsencesCm}
                      disabled={!mod.absencesComptees}
                      onChange={(e) => void patch(mod, { compterAbsencesCm: e.target.checked })}
                      inputProps={{ 'aria-label': `${tr('Compter les CM')} — ${mod.intitule}` }}
                    />
                  </TableCell>
                  <TableCell>
                    <TextField
                      type="number"
                      size="small"
                      defaultValue={mod.seuilAbsences}
                      disabled={!mod.absencesComptees}
                      inputProps={{ min: 1, max: 50, 'aria-label': `${tr('Seuil')} — ${mod.intitule}` }}
                      sx={{ width: 90 }}
                      onBlur={(e) => {
                        const value = Number(e.target.value);
                        if (value >= 1 && value <= 50 && value !== mod.seuilAbsences) void patch(mod, { seuilAbsences: value });
                      }}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Attribution des salles (N2) / salles du département (N1)
// ---------------------------------------------------------------------------

function SallesPanel({ onSaved }: { onSaved: (message: string) => void }) {
  const { tr } = useI18n();
  const { role } = useAuth();
  const [data, setData] = useState<{ salles: Room[]; attributions: SalleAttribution[]; departements: string[] } | null>(null);
  const [departement, setDepartement] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await apiFetch<{ salles: Room[]; attributions: SalleAttribution[]; departements: string[] }>('/settings/salles');
      setData(result);
      setDepartement((current) => current || result.departements[0] || '');
    } catch (err) {
      setError(errorText(err, 'Salles indisponibles.'));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!data) return;
    setSelected(new Set(data.attributions.filter((a) => a.departement === departement).map((a) => a.salleCode)));
  }, [data, departement]);

  const ownerOf = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const a of data?.attributions || []) map.set(a.salleCode, [...(map.get(a.salleCode) || []), a.departement]);
    return map;
  }, [data]);

  async function save() {
    setError(null);
    try {
      await apiFetch('/settings/salles', { method: 'PUT', body: JSON.stringify({ departement, salles: [...selected] }) });
      onSaved(`${selected.size} ${tr('salle(s) attribuée(s) à')} ${departement}.`);
      await load();
    } catch (err) {
      setError(errorText(err, 'Attribution impossible.'));
    }
  }

  if (!data) return error ? <Alert severity="error">{error}</Alert> : <CircularProgress />;
  const editable = role === 'N2';

  return (
    <Card variant="outlined">
      <CardContent>
        <Typography variant="h3" sx={{ mb: 0.5 }}>{tr(editable ? 'Attribution des salles aux départements' : 'Salles attribuées au département')}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {tr(
            editable
              ? 'Le chef de département ne pourra programmer séances et EMD que dans les salles cochées. Sans attribution, toutes les salles restent utilisables.'
              : 'Attribuées par le doyen. Les séances et les EMD ne peuvent être programmés que dans ces salles.',
          )}
        </Typography>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {editable && (
          <TextField select size="small" label={tr('Département')} value={departement} onChange={(e) => setDepartement(e.target.value)} sx={{ mb: 2, minWidth: 280 }}>
            {data.departements.map((d) => (
              <MenuItem key={d} value={d}>{d}</MenuItem>
            ))}
          </TextField>
        )}
        {!editable && selected.size === 0 && (
          <Alert severity="info" sx={{ mb: 2 }}>{tr('Aucune attribution : toutes les salles sont utilisables.')}</Alert>
        )}
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', lg: 'repeat(3, 1fr)' }, gap: 0.5 }}>
          {data.salles
            .filter((room) => editable || selected.has(room.code))
            .map((room) => {
              const others = (ownerOf.get(room.code) || []).filter((d) => d !== departement);
              return (
                <FormControlLabel
                  key={room.code}
                  control={
                    <Checkbox
                      checked={selected.has(room.code)}
                      disabled={!editable || room.statut === 'maintenance'}
                      onChange={(e) => {
                        const next = new Set(selected);
                        if (e.target.checked) next.add(room.code);
                        else next.delete(room.code);
                        setSelected(next);
                      }}
                    />
                  }
                  label={
                    <Box>
                      <Typography sx={{ fontSize: '0.9rem', fontWeight: 600 }}>
                        {room.code} <Typography component="span" color="text.secondary" sx={{ fontSize: '0.8rem', fontWeight: 400 }}>· {room.capacite} {tr('places')}</Typography>
                      </Typography>
                      {(others.length > 0 || room.statut === 'maintenance') && (
                        <Typography color="text.secondary" sx={{ fontSize: '0.75rem' }}>
                          {room.statut === 'maintenance' ? tr('En maintenance') : `${tr('Partagée avec')} ${others.join(', ')}`}
                        </Typography>
                      )}
                    </Box>
                  }
                />
              );
            })}
        </Box>
        {editable && (
          <Box sx={{ mt: 2 }}>
            <Button variant="contained" onClick={() => void save()} disabled={!departement}>
              {tr('Attribuer')} {selected.size} {tr('salle(s)')}
            </Button>
          </Box>
        )}
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Calendrier universitaire (N3)
// ---------------------------------------------------------------------------

export function CalendrierPanel({ onSaved }: { onSaved: (message: string) => void }) {
  const { tr, lang } = useI18n();
  const { role } = useAuth();
  const locale = lang === 'ar' ? 'ar-DZ' : lang === 'en' ? 'en-US' : 'fr-FR';
  const [periodes, setPeriodes] = useState<CalendrierPeriode[]>([]);
  const [form, setForm] = useState({ type: 'ferie' as CalendrierPeriodeType, libelle: '', dateDebut: '', dateFin: '', annee: '2026-2027' });
  const [error, setError] = useState<string | null>(null);
  const editable = role === 'N3';

  const load = useCallback(async () => {
    try {
      setPeriodes(await apiFetch<CalendrierPeriode[]>('/calendrier'));
    } catch (err) {
      setError(errorText(err, 'Calendrier indisponible.'));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function add() {
    setError(null);
    try {
      await apiFetch('/calendrier', {
        method: 'POST',
        body: JSON.stringify({ ...form, dateFin: form.dateFin || form.dateDebut }),
      });
      onSaved(`${tr(PERIOD_LABELS[form.type])} « ${form.libelle} » ${tr('ajouté au calendrier.')}`);
      setForm({ ...form, libelle: '', dateDebut: '', dateFin: '' });
      await load();
    } catch (err) {
      setError(errorText(err, 'Ajout impossible.'));
    }
  }

  async function remove(id: string) {
    setError(null);
    try {
      await apiFetch(`/calendrier/${id}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      setError(errorText(err, 'Suppression impossible.'));
    }
  }

  const fmt = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });

  return (
    <Card variant="outlined">
      <CardContent>
        <Typography variant="h3" sx={{ mb: 0.5 }}>{tr('Calendrier universitaire')}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {tr('Aucune séance n’est générée un jour férié ou pendant les vacances ; pendant le Ramadan, les séances suivent la grille Ramadan.')}
        </Typography>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {editable && (
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ mb: 2 }}>
            <TextField select size="small" label={tr('Type')} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as CalendrierPeriodeType })} sx={{ minWidth: 150 }}>
              {(Object.keys(PERIOD_LABELS) as CalendrierPeriodeType[]).map((type) => (
                <MenuItem key={type} value={type}>{tr(PERIOD_LABELS[type])}</MenuItem>
              ))}
            </TextField>
            <TextField size="small" label={tr('Libellé')} value={form.libelle} onChange={(e) => setForm({ ...form, libelle: e.target.value })} />
            <TextField size="small" type="date" label={tr('Du')} InputLabelProps={{ shrink: true }} value={form.dateDebut} onChange={(e) => setForm({ ...form, dateDebut: e.target.value })} />
            <TextField size="small" type="date" label={tr('Au')} InputLabelProps={{ shrink: true }} value={form.dateFin} onChange={(e) => setForm({ ...form, dateFin: e.target.value })} />
            <Button variant="contained" startIcon={<AddIcon />} disabled={!form.libelle || !form.dateDebut} onClick={() => void add()}>
              {tr('Ajouter')}
            </Button>
          </Stack>
        )}
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>{tr('Période')}</TableCell>
              <TableCell>{tr('Type')}</TableCell>
              <TableCell>{tr('Dates')}</TableCell>
              {editable && <TableCell />}
            </TableRow>
          </TableHead>
          <TableBody>
            {periodes.map((p) => (
              <TableRow key={p.id}>
                <TableCell>{p.libelle}</TableCell>
                <TableCell>
                  <Chip size="small" variant="outlined" label={tr(PERIOD_LABELS[p.type])} color={p.type === 'ferie' || p.type === 'vacances' ? 'error' : p.type === 'ramadan' ? 'info' : 'default'} />
                </TableCell>
                <TableCell>{p.dateDebut === p.dateFin ? fmt(p.dateDebut) : `${fmt(p.dateDebut)} → ${fmt(p.dateFin)}`}</TableCell>
                {editable && (
                  <TableCell align="right">
                    <IconButton color="error" aria-label={`${tr('Supprimer')} ${p.libelle}`} onClick={() => void remove(p.id)}>
                      <DeleteOutlineIcon fontSize="small" />
                    </IconButton>
                  </TableCell>
                )}
              </TableRow>
            ))}
            {!periodes.length && (
              <TableRow>
                <TableCell colSpan={4}>{tr('Aucune période saisie.')}</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------

export function SettingsPage() {
  const { role } = useAuth();
  const { tr } = useI18n();
  const tabs = useMemo<{ key: TabKey; label: string }[]>(() => {
    if (role === 'N1') {
      return [
        { key: 'grille', label: 'Grille horaire' },
        { key: 'charges', label: 'Charges & pondérations' },
        { key: 'modules', label: 'Assiduité des modules' },
        { key: 'salles', label: 'Salles' },
        { key: 'calendrier', label: 'Calendrier' },
      ];
    }
    if (role === 'N2') return [{ key: 'salles', label: 'Attribution des salles' }, { key: 'calendrier', label: 'Calendrier' }];
    return [{ key: 'calendrier', label: 'Calendrier universitaire' }];
  }, [role]);
  const [tab, setTab] = useState<TabKey>(tabs[0].key);
  const [settings, setSettings] = useState<DepartmentSettings | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    if (role !== 'N1') return;
    try {
      setSettings(await apiFetch<DepartmentSettings>('/settings/department'));
    } catch (err) {
      setError(errorText(err, 'Paramètres indisponibles. Les migrations 0012 à 0017 sont-elles appliquées ?'));
    }
  }, [role]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const onSaved = (message: string) => {
    setNotice(tr(message));
    void loadSettings();
  };

  return (
    <>
      <PageHeader
        title="Paramètres"
        subtitle={
          role === 'N1'
            ? 'Grilles horaires, pondérations, charges de référence et règles d’assiduité du département.'
            : role === 'N2'
              ? 'Attribution des salles de la faculté aux départements.'
              : 'Calendrier universitaire : semestres, jours fériés, vacances et Ramadan.'
        }
      />
      {notice && <Alert severity="success" onClose={() => setNotice(null)} sx={{ mb: 2 }}>{notice}</Alert>}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {tabs.length > 1 && (
        <Tabs value={tab} onChange={(_, value: TabKey) => setTab(value)} variant="scrollable" allowScrollButtonsMobile sx={{ mb: 2 }}>
          {tabs.map((t) => (
            <Tab key={t.key} value={t.key} label={tr(t.label)} />
          ))}
        </Tabs>
      )}
      {tab === 'grille' && settings && (
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' }, gap: 2 }}>
          <GrilleEditor type="normale" initialSlots={settings.grilles.normale?.creneaux || []} initialPause={settings.grilles.normale?.pause || null} onSaved={onSaved} />
          <GrilleEditor type="ramadan" initialSlots={settings.grilles.ramadan?.creneaux || []} initialPause={settings.grilles.ramadan?.pause || null} onSaved={onSaved} />
        </Box>
      )}
      {tab === 'charges' && settings && <ChargesPanel settings={settings} onSaved={onSaved} />}
      {tab === 'modules' && <ModulesPanel onSaved={onSaved} />}
      {tab === 'salles' && <SallesPanel onSaved={onSaved} />}
      {tab === 'calendrier' && <CalendrierPanel onSaved={onSaved} />}
    </>
  );
}
