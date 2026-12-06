import { useCallback, useEffect, useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import type { DetteOption, InscriptionDette, Module } from '../../shared/types';
import { apiFetch, ApiError } from '../api';
import { useAuth } from '../auth/AuthProvider';
import { SEMESTER } from '../constants';
import { PageHeader } from '../components/PageHeader';
import { StatusChip } from '../components/StatusChip';
import { ResponsiveList } from '../components/ResponsiveList';
import { DebtSimulator } from '../components/DebtSimulator';
import type { Niveau } from '../../shared/lmdRules';
import { useRealtimeTableSync } from '../hooks/useRealtimeTableSync';
import { useI18n } from '../i18n';

interface StudentOption {
  id: string;
  nom: string;
  groupeId: string;
  groupeLibelle: string;
}

const WEEKDAY = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];

function DetteChoice({ dette, onChosen }: { dette: InscriptionDette; onChosen: (message: string) => void }) {
  const { tr } = useI18n();
  const [options, setOptions] = useState<DetteOption[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<DetteOption[]>(`/dettes/${dette.id}/options?semestre=${encodeURIComponent(SEMESTER)}`)
      .then(setOptions)
      .catch((err) => setError(err instanceof Error ? err.message : tr('Options indisponibles.')));
  }, [dette.id, tr]);

  async function choose(option: DetteOption) {
    setError(null);
    try {
      await apiFetch(`/dettes/${dette.id}/choice`, {
        method: 'POST',
        body: JSON.stringify({ groupeId: option.groupeId, semestre: SEMESTER }),
      });
      onChosen(`${tr('Vous suivrez')} « ${dette.moduleIntitule} » ${tr('avec')} ${option.groupeLibelle}. ${tr('Les séances apparaissent dans votre emploi du temps.')}`);
    } catch (err) {
      const details = err instanceof ApiError ? (err.details as { conflicts?: { message: string }[] } | undefined) : undefined;
      setError(details?.conflicts?.[0]?.message || (err instanceof Error ? err.message : tr('Choix impossible.')));
    }
  }

  if (error) return <Alert severity="error">{error}</Alert>;
  if (!options) return <CircularProgress size={20} />;
  if (!options.length) return <Alert severity="info">{tr('Aucun groupe ne suit ce module ce semestre.')}</Alert>;

  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 1.5 }}>
      {options.map((option) => (
        <Card key={option.groupeId} variant="outlined" sx={{ borderColor: option.compatible ? 'success.main' : 'divider' }}>
          <CardContent>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
              <Typography sx={{ fontWeight: 600 }}>{option.groupeLibelle}</Typography>
              <Chip size="small" color={option.compatible ? 'success' : 'error'} variant="outlined" label={tr(option.compatible ? 'Compatible' : 'Incompatible')} />
            </Stack>
            <Stack spacing={0.25} sx={{ mb: 1 }}>
              {option.seances.map((s) => (
                <Typography key={s.id} sx={{ fontSize: '0.85rem' }}>
                  {s.type} — {tr(WEEKDAY[new Date(`${s.jour}T12:00:00`).getDay()])} {s.creneau.debut}–{s.creneau.fin}, {s.salleCode}
                </Typography>
              ))}
            </Stack>
            {option.conflits.map((c) => (
              <Typography key={c} color="error" sx={{ fontSize: '0.8rem' }}>{c}</Typography>
            ))}
            <Button size="small" variant="contained" disabled={!option.compatible} onClick={() => void choose(option)} sx={{ mt: 1 }}>
              {tr('Choisir ce groupe')}
            </Button>
          </CardContent>
        </Card>
      ))}
    </Box>
  );
}

export function DettesPage() {
  const { role, claims } = useAuth();
  const { tr } = useI18n();
  const [dettes, setDettes] = useState<InscriptionDette[]>([]);
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [modules, setModules] = useState<Module[]>([]);
  const [student, setStudent] = useState<StudentOption | null>(null);
  const [moduleId, setModuleId] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isN1 = role === 'N1';
  const [studentLevel, setStudentLevel] = useState<Niveau>('L3');
  useEffect(() => {
    if (role !== 'A1') return;
    apiFetch<{ groups: { id: string; niveau: string }[] }>('/catalog')
      .then((data) => {
        const niveau = data.groups.find((g) => (claims?.groupeIds || []).includes(g.id))?.niveau;
        if (niveau && ['L1', 'L2', 'L3', 'M1', 'M2'].includes(niveau)) setStudentLevel(niveau as Niveau);
      })
      .catch(() => undefined);
  }, [role, claims?.groupeIds]);
  const debtNames = useMemo(() => dettes.map((d) => d.moduleIntitule), [dettes]);

  const load = useCallback(async () => {
    try {
      setDettes(await apiFetch<InscriptionDette[]>('/dettes'));
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Inscriptions indisponibles.'));
    }
  }, [tr]);

  useEffect(() => {
    void load();
    if (isN1) {
      apiFetch<StudentOption[]>('/dettes/students').then(setStudents).catch(() => setStudents([]));
      apiFetch<{ modules: Module[] }>('/catalog')
        .then((data) => setModules(data.modules.filter((m) => m.departement === claims?.departement)))
        .catch(() => setModules([]));
    }
  }, [load, isN1, claims?.departement]);

  useRealtimeTableSync(['inscriptions_dettes'], () => void load());

  const studentGroupLevel = useMemo(() => student?.groupeLibelle.split(' ')[0], [student]);

  async function register() {
    if (!student) return;
    setError(null);
    try {
      await apiFetch('/dettes', { method: 'POST', body: JSON.stringify({ etudiantId: student.id, moduleId }) });
      setNotice(`${student.nom} ${tr('est inscrit(e) en dette. L’étudiant est notifié et doit choisir son groupe.')}`);
      setStudent(null);
      setModuleId('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Inscription impossible.'));
    }
  }

  async function remove(dette: InscriptionDette) {
    if (!window.confirm(`${tr('Retirer l’inscription en dette de')} ${dette.etudiantNom} ?`)) return;
    try {
      await apiFetch(`/dettes/${dette.id}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Suppression impossible.'));
    }
  }

  return (
    <>
      <PageHeader
        title={role === 'A1' ? 'Mes modules en dette' : 'Étudiants endettés'}
        subtitle={
          role === 'A1'
            ? 'Choisissez le groupe dont les séances ne chevauchent pas votre emploi du temps.'
            : 'Inscription des étudiants qui repassent un module d’un autre niveau ; leurs séances sont prises en compte dans la détection des conflits.'
        }
      />
      {notice && <Alert severity="success" onClose={() => setNotice(null)} sx={{ mb: 2 }}>{notice}</Alert>}
      {error && <Alert severity="error" onClose={() => setError(null)} sx={{ mb: 2 }}>{error}</Alert>}

      {isN1 && (
        <Card variant="outlined" sx={{ mb: 2 }}>
          <CardContent>
            <Typography variant="h3" sx={{ mb: 1.5 }}>{tr('Inscrire un étudiant en dette')}</Typography>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5}>
              <Autocomplete
                size="small"
                options={students}
                value={student}
                onChange={(_, value) => setStudent(value)}
                getOptionLabel={(o) => `${o.nom} — ${o.groupeLibelle}`}
                isOptionEqualToValue={(a, b) => a.id === b.id}
                renderInput={(params) => <TextField {...params} label={tr('Étudiant')} />}
                sx={{ minWidth: 340 }}
              />
              <TextField select size="small" label={tr('Module à repasser')} value={moduleId} onChange={(e) => setModuleId(e.target.value)} sx={{ minWidth: 260 }}>
                {modules
                  .filter((m) => !studentGroupLevel || m.niveau !== studentGroupLevel)
                  .map((m) => (
                    <MenuItem key={m.id} value={m.id}>{m.intitule} ({m.niveau})</MenuItem>
                  ))}
              </TextField>
              <Button variant="contained" disabled={!student || !moduleId} onClick={() => void register()}>{tr('Inscrire')}</Button>
            </Stack>
          </CardContent>
        </Card>
      )}

      {role === 'A1' ? (
        <Stack spacing={2}>
          {!dettes.length && <Alert severity="info">{tr('Vous n’avez aucun module en dette.')}</Alert>}
          {dettes.map((dette) => (
            <Card key={dette.id} variant="outlined">
              <CardContent>
                <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
                  <Typography variant="h3">{dette.moduleIntitule}</Typography>
                  <StatusChip value={dette.statut} />
                </Stack>
                {dette.statut === 'inscrit' ? (
                  <Typography color="text.secondary">
                    {tr('Groupe choisi')} : {dette.groupeDetteId}. {tr('Les séances figurent dans votre emploi du temps et sur la liste d’appel du groupe.')}
                  </Typography>
                ) : (
                  <DetteChoice
                    dette={dette}
                    onChosen={(message) => {
                      setNotice(message);
                      void load();
                    }}
                  />
                )}
              </CardContent>
            </Card>
          ))}
          <DebtSimulator key={studentLevel} debtModules={debtNames} defaultLevel={studentLevel} />
        </Stack>
      ) : (
        <Card variant="outlined">
          <CardContent>
            <ResponsiveList
              rows={dettes}
              getKey={(d) => d.id}
              empty={tr('Aucun étudiant endetté.')}
              actions={isN1 ? (d) => <Button size="small" color="error" onClick={() => void remove(d)}>{tr('Retirer')}</Button> : undefined}
              columns={[
                { key: 'etu', label: tr('Étudiant'), primary: true, render: (d) => d.etudiantNom },
                { key: 'orig', label: tr('Groupe d’origine'), render: (d) => d.groupeOrigineId },
                { key: 'mod', label: tr('Module en dette'), render: (d) => d.moduleIntitule },
                { key: 'grp', label: tr('Groupe de dette'), render: (d) => d.groupeDetteId || '—' },
                { key: 'statut', label: tr('Statut'), render: (d) => <StatusChip value={d.statut} /> },
              ]}
            />
          </CardContent>
        </Card>
      )}
    </>
  );
}
