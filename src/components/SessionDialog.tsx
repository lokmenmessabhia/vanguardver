import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import type { GrilleHoraire, Group, Module, Room, Session, SessionType, UserProfile } from '../../shared/types';
import {
  addDaysIsoShared,
  buildSectionsCatalog,
  DEFAULT_SEMESTER_WEEKS,
  getSectionKey,
  getWeekdayFromIso,
  isStudyDayIso,
  parseSubgroup,
  STUDY_WEEKDAYS,
  sundayOfIso,
} from '../../shared/timetable';
import { apiFetch, ApiError } from '../api';
import { SEMESTER } from '../constants';
import { useRealtimeTableSync } from '../hooks/useRealtimeTableSync';
import { formatLongDate, isoDate, studyWeekStart } from '../utils/date';
import { useI18n } from '../i18n';

interface Catalog {
  modules: (Module & { id: string })[];
  groups: (Group & { id: string })[];
  teachers: (UserProfile & { id: string })[];
  rooms: (Room & { id: string })[];
}

interface TimetableContext {
  grilles: { normale: GrilleHoraire | null; ramadan: GrilleHoraire | null };
  sallesAttribuees: string[] | null;
}

interface Conflict {
  type: string;
  message: string;
  seanceId: string;
}

interface SlotSuggestion {
  jour: string;
  creneau: { debut: string; fin: string };
}

export function SessionDialog({
  open,
  onClose,
  onCreated,
  onDeleteDraft,
  editingSession,
  defaultWeekStart,
  defaultSectionKey,
  defaultGroupId,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (mode: 'create' | 'edit', warnings?: string[]) => void;
  onDeleteDraft?: (session: Session) => void;
  editingSession?: Session | null;
  defaultWeekStart?: string;
  defaultSectionKey?: string;
  defaultGroupId?: string;
}) {
  const { lang, tr } = useI18n();
  const locale = lang === 'ar' ? 'ar-DZ' : lang === 'en' ? 'en-US' : 'fr-FR';
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<Conflict[]>([]);
  const [suggestions, setSuggestions] = useState<SlotSuggestion[]>([]);

  const [moduleId, setModuleId] = useState('M1');
  const [type, setType] = useState<SessionType>('CM');
  const [sectionKey, setSectionKey] = useState('');
  const [groupeId, setGroupeId] = useState('');
  const [enseignantId, setEnseignantId] = useState('');
  const [salleCode, setSalleCode] = useState('A101');

  const [recurrence, setRecurrence] = useState<'hebdomadaire' | 'ponctuelle' | 'quinzaine'>('hebdomadaire');
  // E-11 : sous-groupe de TP (moitié A ou B du groupe) ; vide = tout le groupe.
  const [sousGroupe, setSousGroupe] = useState<'' | 'A' | 'B' | 'AB'>('');
  const isSeries = recurrence === 'hebdomadaire' || recurrence === 'quinzaine';
  // E-11 : alternance A/B (création d'une série de TP seulement).
  const alternateAB = !editingSession && type === 'TP' && sousGroupe === 'AB';
  const [studyWeekday, setStudyWeekday] = useState<number>(0);
  const [weekStartSunday, setWeekStartSunday] = useState<string>(
    defaultWeekStart || isoDate(studyWeekStart(new Date())),
  );
  const [weeks, setWeeks] = useState<number>(DEFAULT_SEMESTER_WEEKS);
  const [jour, setJour] = useState<string>(defaultWeekStart || isoDate(studyWeekStart(new Date())));
  const [editScope, setEditScope] = useState<'series' | 'single'>('series');

  const [debut, setDebut] = useState('08:30');
  const [fin, setFin] = useState('10:00');
  const [context, setContext] = useState<TimetableContext | null>(null);

  // RG-02 : créneaux de la grille du département ; salles attribuées par le doyen.
  useEffect(() => {
    if (!open) return;
    apiFetch<TimetableContext>('/settings/timetable-context')
      .then(setContext)
      .catch(() => setContext(null));
  }, [open]);
  const gridSlots = context?.grilles.normale?.creneaux || [];
  const gridPause = context?.grilles.normale?.pause || null;
  // E-11 : un TP de 3 h occupe deux créneaux consécutifs, sans enjamber la pause.
  const gridOptions = useMemo(() => {
    const singles = gridSlots.map((slot, index) => ({ ...slot, index, double: false }));
    if (type !== 'TP') return singles;
    const doubles = gridSlots.slice(0, -1).flatMap((slot, index) => {
      const next = gridSlots[index + 1];
      const spansPause = gridPause && gridPause.debut >= slot.fin && gridPause.debut < next.debut;
      return spansPause ? [] : [{ debut: slot.debut, fin: next.fin, index, double: true }];
    });
    return [...singles, ...doubles];
  }, [gridSlots, gridPause, type]);
  const availableRooms = useMemo(() => {
    const rooms = catalog?.rooms || [];
    const allowed = context?.sallesAttribuees;
    return allowed ? rooms.filter((room) => allowed.includes(room.code)) : rooms;
  }, [catalog?.rooms, context?.sallesAttribuees]);

  const sections = useMemo(
    () => buildSectionsCatalog(catalog?.groups || []),
    [catalog?.groups],
  );

  const selectedSection = useMemo(
    () => sections.find((s) => s.key === sectionKey) || sections[0],
    [sections, sectionKey],
  );

  const sectionGroups = useMemo(
    () => selectedSection?.groups || [],
    [selectedSection],
  );

  const loadOptions = useCallback(
    (silent = false) => {
      if (!open) return;
      if (!silent) {
        setError(null);
        setConflicts([]);
        setSuggestions([]);
        setLoading(true);
      }
      apiFetch<Catalog>('/catalog')
        .then((data) => {
          setCatalog(data);
          if (silent) return;

          const allSections = buildSectionsCatalog(data.groups || []);
          const fallbackSunday = defaultWeekStart || isoDate(studyWeekStart(new Date()));

          if (editingSession) {
            setModuleId(editingSession.moduleId);
            setType(editingSession.type);
            const editGroup = data.groups.find((g) => g.id === editingSession.groupeId);
            const editSectionKey =
              editingSession.sectionKey ||
              (editGroup ? getSectionKey(editGroup) : allSections[0]?.key || '');
            setSectionKey(editSectionKey);
            setGroupeId(editingSession.groupeId);
            setEnseignantId(editingSession.enseignantId);
            setSalleCode(editingSession.salleCode);
            setJour(editingSession.jour);
            setDebut(editingSession.creneau.debut);
            setFin(editingSession.creneau.fin);
            const weekday = getWeekdayFromIso(editingSession.jour);
            setStudyWeekday(weekday <= 4 ? weekday : 0);
            setWeekStartSunday(sundayOfIso(editingSession.jour));
            setEditScope(editingSession.isWeekly ? 'series' : 'single');
            setSousGroupe(parseSubgroup(editingSession.groupeLibelle) || '');
            return;
          }

          const preferredSection =
            allSections.find((s) => s.key === defaultSectionKey) || allSections[0];
          const preferredGroup =
            preferredSection?.groups.find((g) => g.id === defaultGroupId) ||
            preferredSection?.groups[0];
          const defaultModule =
            data.modules.find((module) => module.id === 'M1') || data.modules[0];
          const defaultTeacher =
            data.teachers.find((teacher) => teacher.nom.includes('Haddad')) ||
            data.teachers[0];
          const defaultRoom =
            data.rooms.find((room) => room.statut === 'disponible') || data.rooms[0];

          setModuleId(defaultModule?.id || '');
          setType(defaultGroupId ? 'TD' : 'CM');
          setSectionKey(preferredSection?.key || '');
          setGroupeId(preferredGroup?.id || '');
          setEnseignantId(defaultTeacher?.id || '');
          setSalleCode(defaultRoom?.code || '');
          setRecurrence('hebdomadaire');
          setStudyWeekday(0);
          setWeekStartSunday(fallbackSunday);
          setWeeks(DEFAULT_SEMESTER_WEEKS);
          setJour(fallbackSunday);
          setDebut('08:30');
          setFin('10:00');
          setEditScope('series');
          setSousGroupe('');
        })
        .catch((err) => setError(err instanceof Error ? err.message : tr('Catalogue indisponible.')))
        .finally(() => {
          if (!silent) setLoading(false);
        });
    },
    [open, editingSession, defaultWeekStart, defaultSectionKey, defaultGroupId, tr],
  );

  useEffect(() => {
    loadOptions(false);
  }, [loadOptions]);

  useRealtimeTableSync(
    ['modules', 'groupes', 'users', 'salles', 'seances'],
    () => loadOptions(true),
    open,
  );

  function handleSectionChange(nextKey: string) {
    setSectionKey(nextKey);
    const sec = sections.find((s) => s.key === nextKey);
    if (sec && sec.groups.length > 0 && !sec.groups.some((g) => g.id === groupeId)) {
      setGroupeId(sec.groups[0].id);
    }
  }

  const effectiveJour = useMemo(() => {
    if (editingSession) {
      if (editingSession.isWeekly && editScope === 'series') {
        return addDaysIsoShared(sundayOfIso(editingSession.jour), studyWeekday);
      }
      return jour;
    }
    if (isSeries) {
      return addDaysIsoShared(sundayOfIso(weekStartSunday), studyWeekday);
    }
    return jour;
  }, [editingSession, editScope, studyWeekday, jour, isSeries, weekStartSunday]);

  const studyDayInvalid = Boolean(effectiveJour && !isStudyDayIso(effectiveJour));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!isStudyDayIso(effectiveJour)) {
      setError(tr('Les séances ne peuvent avoir lieu que du dimanche au jeudi (pas de cours le vendredi ni le samedi).'));
      return;
    }
    setError(null);
    setConflicts([]);
    setSuggestions([]);
    setSaving(true);
    try {
      const payload = {
        moduleId,
        type,
        groupeId: type === 'CM' ? '' : groupeId,
        sectionKey: selectedSection?.key || sectionKey,
        enseignantId,
        salleCode,
        jour: effectiveJour,
        creneau: { debut, fin },
        semestre: SEMESTER,
        // Alternance A/B : une séance chaque semaine pour l'enseignant (A puis B).
        recurrence: editingSession ? 'ponctuelle' : alternateAB ? 'hebdomadaire' : recurrence,
        weeks,
        scope: editingSession?.isWeekly ? editScope : 'single',
        sousGroupe: type === 'TP' && sousGroupe ? sousGroupe : undefined,
      };
      if (editingSession) {
        const saved = await apiFetch<Session>(`/sessions/${editingSession.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        onCreated('edit', saved.warnings);
      } else {
        const saved = await apiFetch<Session>('/sessions', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onCreated('create', saved.warnings);
      }
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        const details = err.details as
          | { conflicts?: Conflict[]; suggestions?: SlotSuggestion[] }
          | undefined;
        setConflicts(details?.conflicts || []);
        setSuggestions(details?.suggestions || []);
      } else {
        setError(err instanceof Error ? err.message : tr('Enregistrement impossible.'));
      }
    } finally {
      setSaving(false);
    }
  }

  function applySuggestion(suggestion: SlotSuggestion) {
    setJour(suggestion.jour);
    const weekday = getWeekdayFromIso(suggestion.jour);
    if (weekday <= 4) {
      setStudyWeekday(weekday);
    }
    if (isSeries && !editingSession) {
      setWeekStartSunday(sundayOfIso(suggestion.jour));
    }
    setDebut(suggestion.creneau.debut);
    setFin(suggestion.creneau.fin);
    setConflicts([]);
    setSuggestions([]);
    setError(null);
  }

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle>
        {tr(editingSession ? 'Modifier la séance — brouillon' : 'Nouvelle séance — brouillon')}
      </DialogTitle>
      <DialogContent>
        <Stack component="form" spacing={2} onSubmit={submit} sx={{ mt: 1 }}>
          <Alert severity="info">
            {tr('L’EDT est structuré par section (pour les cours CM) et par groupe (pour les TD/TP), du dimanche au jeudi.')}
          </Alert>
          {error && <Alert severity="error">{tr(error)}</Alert>}
          {studyDayInvalid && (
            <Alert severity="warning">
              {tr('Le jour choisi tombe un vendredi ou un samedi. Choisissez un jour d’étude entre le dimanche et le jeudi.')}
            </Alert>
          )}
          {conflicts.length > 0 && (
            <Alert severity="warning">
              <Typography fontWeight={700} sx={{ mb: 1 }}>
                {conflicts.length} {tr('conflit(s) détecté(s) côté serveur :')}
              </Typography>
              <Stack component="ul" spacing={0.5} sx={{ pl: 2, m: 0 }}>
                {conflicts.map((conflict, index) => (
                  <li key={`${conflict.seanceId}-${conflict.type}-${index}`}>
                    <Typography variant="body2">{conflict.message}</Typography>
                  </li>
                ))}
              </Stack>
            </Alert>
          )}
          {suggestions.length > 0 && (
            <Alert severity="info">
              <Typography fontWeight={700} sx={{ mb: 0.5 }}>
                {tr('Créneaux libres proposés (dimanche – jeudi)')}
              </Typography>
              <Typography variant="body2" sx={{ mb: 1.25 }}>
                {tr('Ces créneaux sont disponibles pour l’enseignant, la salle et la section/groupe :')}
              </Typography>
              <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                {suggestions.map((suggestion) => (
                  <Button
                    key={`${suggestion.jour}-${suggestion.creneau.debut}`}
                    size="small"
                    variant="outlined"
                    onClick={() => applySuggestion(suggestion)}
                    sx={{ textTransform: 'none' }}
                  >
                    {formatLongDate(suggestion.jour, locale)} · {suggestion.creneau.debut}–
                    {suggestion.creneau.fin}
                  </Button>
                ))}
              </Stack>
            </Alert>
          )}

          {!editingSession ? (
            <Box>
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.75 }}>
                {tr('Mode de planification')}
              </Typography>
              <ToggleButtonGroup
                size="small"
                exclusive
                value={recurrence}
                onChange={(_e, val) => {
                  if (!val) return;
                  setRecurrence(val);
                  if (val === 'ponctuelle' && sousGroupe === 'AB') setSousGroupe('');
                }}
              >
                <ToggleButton value="hebdomadaire">
                  {tr('Hebdomadaire (tout le semestre)')}
                </ToggleButton>
                <ToggleButton value="quinzaine">
                  {tr('Une semaine sur deux (A/B)')}
                </ToggleButton>
                <ToggleButton value="ponctuelle">
                  {tr('Ponctuelle (ajustement / date précise)')}
                </ToggleButton>
              </ToggleButtonGroup>
            </Box>
          ) : (
            editingSession.isWeekly && (
              <TextField
                select
                label={tr('Portée de la modification')}
                value={editScope}
                onChange={(e) => setEditScope(e.target.value as 'series' | 'single')}
                fullWidth
              >
                <MenuItem value="series">
                  {tr('Toute la série hebdomadaire (recommandé pour l’EDT du semestre)')}
                </MenuItem>
                <MenuItem value="single">
                  {tr('Uniquement cette date')} ({formatLongDate(editingSession.jour, locale)}) — {tr('ajustement ponctuel')}
                </MenuItem>
              </TextField>
            )
          )}

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
            <TextField
              select
              label={tr('Section')}
              value={selectedSection?.key || ''}
              onChange={(event) => handleSectionChange(event.target.value)}
              required
            >
              {sections.map((sec) => (
                <MenuItem key={sec.key} value={sec.key}>
                  {sec.label} ({sec.groups.length} {tr(sec.groups.length > 1 ? 'groupes' : 'groupe')})
                </MenuItem>
              ))}
            </TextField>

            <TextField
              select
              label={tr('Type de séance')}
              value={type}
              onChange={(event) => setType(event.target.value as SessionType)}
              required
            >
              <MenuItem value="CM">{tr('CM — Cours (toute la section)')}</MenuItem>
              <MenuItem value="TD">{tr('TD — Travaux dirigés (par groupe)')}</MenuItem>
              <MenuItem value="TP">{tr('TP — Travaux pratiques (par groupe)')}</MenuItem>
            </TextField>

            {type === 'CM' ? (
              <TextField
                label={tr('Audience')}
                value={`${tr('Toute la section')} (${selectedSection?.label || '—'})`}
                disabled
                helperText={tr('Un cours (CM) bloque la section entière.')}
              />
            ) : (
              <TextField
                select
                label={tr('Groupe')}
                value={sectionGroups.some((g) => g.id === groupeId) ? groupeId : sectionGroups[0]?.id || ''}
                onChange={(event) => setGroupeId(event.target.value)}
                required
                helperText={tr('TD/TP affectés à un groupe de la section.')}
              >
                {sectionGroups.map((group) => (
                  <MenuItem key={group.id} value={group.id}>
                    {group.libelle}
                  </MenuItem>
                ))}
              </TextField>
            )}

            {type === 'TP' && (
              <TextField
                select
                label={tr('Sous-groupe de TP')}
                value={sousGroupe}
                onChange={(event) => setSousGroupe(event.target.value as '' | 'A' | 'B' | 'AB')}
                helperText={
                  alternateAB
                    ? tr('L’enseignant a ce TP chaque semaine : sous-groupe A en semaine A, sous-groupe B en semaine B.')
                    : tr('Le groupe est partagé en deux moitiés (ordre de la liste).')
                }
              >
                <MenuItem value="">{tr('Tout le groupe')}</MenuItem>
                <MenuItem value="A">{tr('Sous-groupe A')}</MenuItem>
                <MenuItem value="B">{tr('Sous-groupe B')}</MenuItem>
                {!editingSession && recurrence !== 'ponctuelle' && (
                  <MenuItem value="AB">{tr('Alterner A et B (une semaine sur deux chacun)')}</MenuItem>
                )}
              </TextField>
            )}

            <TextField
              select
              label={tr('Module')}
              value={moduleId}
              onChange={(event) => setModuleId(event.target.value)}
              required
            >
              {(catalog?.modules || []).map((module) => (
                <MenuItem key={module.id} value={module.id}>
                  {module.id} — {module.intitule}
                </MenuItem>
              ))}
            </TextField>

            <TextField
              select
              label={tr('Enseignant')}
              value={enseignantId}
              onChange={(event) => setEnseignantId(event.target.value)}
              required
            >
              {(catalog?.teachers || []).map((teacher) => (
                <MenuItem key={teacher.id} value={teacher.id}>
                  {teacher.nom}
                </MenuItem>
              ))}
            </TextField>

            <TextField
              select
              label={tr('Salle')}
              value={salleCode}
              onChange={(event) => setSalleCode(event.target.value)}
              required
            >
              {availableRooms.map((room) => (
                <MenuItem key={room.code} value={room.code}>
                  {room.code} — {room.batiment}
                  {room.statut === 'maintenance' ? ' (maintenance)' : ''}
                </MenuItem>
              ))}
            </TextField>

            {(!editingSession && isSeries) ||
            (editingSession?.isWeekly && editScope === 'series') ? (
              <>
                <TextField
                  select
                  label={tr('Jour d’étude (Dim – Jeu)')}
                  value={studyWeekday}
                  onChange={(event) => setStudyWeekday(Number(event.target.value))}
                  required
                >
                  {STUDY_WEEKDAYS.map((day) => (
                    <MenuItem key={day.value} value={day.value}>
                      {day.label}
                    </MenuItem>
                  ))}
                </TextField>
                {!editingSession ? (
                  <TextField
                    label={tr('Nombre de semaines')}
                    type="number"
                    value={weeks}
                    onChange={(event) =>
                      setWeeks(Math.max(1, Math.min(24, Number(event.target.value) || 1)))
                    }
                    inputProps={{ min: 1, max: 24 }}
                    helperText={`${tr('À partir de la semaine du')} ${formatLongDate(sundayOfIso(weekStartSunday), locale)}`}
                    required
                  />
                ) : (
                  <TextField
                    label={tr('Semaine de référence')}
                    value={formatLongDate(effectiveJour, locale)}
                    disabled
                  />
                )}
              </>
            ) : (
              <TextField
                label={tr('Date (dimanche à jeudi)')}
                type="date"
                value={jour}
                onChange={(event) => setJour(event.target.value)}
                InputLabelProps={{ shrink: true }}
                error={studyDayInvalid}
                helperText={tr('Vendredi et samedi exclus.')}
                required
              />
            )}

            {gridSlots.length > 0 && (
              <TextField
                select
                label={tr('Créneau de la grille')}
                value={gridOptions.some((o) => o.debut === debut && o.fin === fin) ? `${debut}-${fin}` : ''}
                onChange={(event) => {
                  const [d, f] = event.target.value.split('-');
                  setDebut(d);
                  setFin(f);
                }}
                helperText={tr('Pendant le Ramadan, la séance passe automatiquement sur le créneau de même rang.')}
                sx={{ gridColumn: '1 / -1' }}
              >
                {gridOptions.map((option) => (
                  <MenuItem key={`${option.debut}-${option.fin}`} value={`${option.debut}-${option.fin}`}>
                    {option.double
                      ? `${tr('TP 3 h')} · ${tr('Créneaux')} ${option.index + 1}+${option.index + 2}`
                      : `${tr('Créneau')} ${option.index + 1}`}{' '}
                    · {option.debut}–{option.fin}
                  </MenuItem>
                ))}
              </TextField>
            )}
            <TextField
              label={tr('Début')}
              type="time"
              value={debut}
              onChange={(event) => setDebut(event.target.value)}
              InputLabelProps={{ shrink: true }}
              required
            />
            <TextField
              label={tr('Fin')}
              type="time"
              value={fin}
              onChange={(event) => setFin(event.target.value)}
              InputLabelProps={{ shrink: true }}
              required
            />
          </Box>

          <Typography variant="caption" color="text.secondary">
            {tr('Contrôles automatiques : jours d’étude (dimanche–jeudi), jours fériés et vacances, grille horaire, salles attribuées, disponibilité R13, et conflits enseignant / salle / section / groupe / étudiants endettés.')}
          </Typography>

          <DialogActions sx={{ px: 0, justifyContent: 'space-between', flexWrap: 'wrap', gap: 1 }}>
            <Box>
              {editingSession && onDeleteDraft && (
                <Button
                  color="error"
                  variant="outlined"
                  startIcon={<DeleteOutlineIcon />}
                  disabled={saving}
                  onClick={() => {
                    onClose();
                    onDeleteDraft(editingSession);
                  }}
                >
                  {tr('Supprimer le brouillon')}
                </Button>
              )}
            </Box>
            <Stack direction="row" spacing={1}>
              <Button onClick={onClose} disabled={saving}>
                {tr('Annuler')}
              </Button>
              <Button type="submit" variant="contained" disabled={saving || loading || studyDayInvalid}>
                {saving
                  ? tr('Enregistrement…')
                  : editingSession
                    ? tr('Enregistrer')
                    : isSeries
                      ? `${tr('Créer le créneau')} (${recurrence === 'quinzaine' && !alternateAB ? Math.ceil(weeks / 2) : weeks} ${tr('séance(s)')})`
                      : tr('Créer le brouillon')}
              </Button>
            </Stack>
          </DialogActions>
        </Stack>
      </DialogContent>
    </Dialog>
  );
}
