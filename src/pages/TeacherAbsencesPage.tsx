import { useCallback, useEffect, useState } from 'react';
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
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import type { AbsenceEnseignant, AbsenceEnseignantStats, UserProfile } from '../../shared/types';
import { apiFetch } from '../api';
import { useAuth } from '../auth/AuthProvider';
import { PageHeader } from '../components/PageHeader';
import { StatusChip } from '../components/StatusChip';
import { StatCard } from '../components/charts';
import { ResponsiveList } from '../components/ResponsiveList';
import { useRealtimeTableSync } from '../hooks/useRealtimeTableSync';
import { useI18n } from '../i18n';
import { useSearchParams } from 'react-router-dom';
import { MonthlyTeacherAbsenceReport } from '../components/MonthlyTeacherAbsenceReport';

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function DecisionDialog({
  absence,
  onClose,
  onDone,
}: {
  absence: AbsenceEnseignant;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const { tr } = useI18n();
  const [decision, setDecision] = useState<'justifiee' | 'injustifiee' | 'levee'>(absence.motif ? 'justifiee' : 'injustifiee');
  const [action, setAction] = useState<'aucune' | 'remplacement' | 'rattrapage'>('remplacement');
  const [motif, setMotif] = useState('');
  const [remplacantId, setRemplacantId] = useState('');
  const [candidates, setCandidates] = useState<UserProfile[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiFetch<UserProfile[]>(`/teacher-absences/${absence.id}/replacements`)
      .then((list) => {
        setCandidates(list);
        setRemplacantId(list[0]?.id || '');
      })
      .catch(() => setCandidates([]));
  }, [absence.id]);

  async function submit() {
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/teacher-absences/${absence.id}/decision`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          motif,
          action: decision === 'levee' ? 'aucune' : action,
          remplacantId: decision !== 'levee' && action === 'remplacement' ? remplacantId : undefined,
        }),
      });
      onDone(
        action === 'remplacement'
          ? 'Décision enregistrée : séance(s) confiée(s) au remplaçant, étudiants notifiés.'
          : 'Décision enregistrée et notifiée à l’enseignant.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Décision impossible.'));
    } finally {
      setSaving(false);
    }
  }

  const sessionCount = absence.seancesIds.length || (absence.seanceId ? 1 : 0);

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>{tr('Décision')} — {absence.enseignantNom}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {error && <Alert severity="error">{error}</Alert>}
          <Typography variant="body2" color="text.secondary">
            {absence.seance
              ? `${absence.seance.moduleIntitule} — ${absence.seance.groupeLibelle}, ${absence.seance.jour} ${absence.seance.creneau.debut}`
              : `${absence.dateDebut} → ${absence.dateFin} (${sessionCount} ${tr('séance(s)')})`}
            {absence.motif ? ` — ${tr('Motif de l’enseignant')} : ${absence.motif}` : ''}
          </Typography>
          <ToggleButtonGroup exclusive value={decision} onChange={(_, v) => v && setDecision(v)} size="small">
            <ToggleButton value="justifiee">{tr('Justifiée')}</ToggleButton>
            <ToggleButton value="injustifiee">{tr('Non justifiée')}</ToggleButton>
            <ToggleButton value="levee">{tr('Lever l’absence')}</ToggleButton>
          </ToggleButtonGroup>
          {decision === 'levee' && (
            <Alert severity="info">{tr('L’enseignant était présent : la séance est rétablie et l’absence n’est pas comptée.')}</Alert>
          )}
          {decision !== 'levee' && (
          <TextField select size="small" label={tr('Suite donnée')} value={action} onChange={(e) => setAction(e.target.value as typeof action)}>
            <MenuItem value="remplacement" disabled={!sessionCount}>{tr('Confier la séance à un remplaçant')}</MenuItem>
            <MenuItem value="rattrapage">{tr('Demander un rattrapage à l’enseignant')}</MenuItem>
            <MenuItem value="aucune">{tr('Aucune (séance annulée)')}</MenuItem>
          </TextField>
          )}
          {decision !== 'levee' && action === 'remplacement' && (
            <TextField
              select
              size="small"
              label={tr('Remplaçant disponible')}
              value={remplacantId}
              onChange={(e) => setRemplacantId(e.target.value)}
              helperText={candidates && !candidates.length ? tr('Aucun enseignant du département n’est libre sur ce créneau.') : tr('Seuls les enseignants libres sur le créneau sont proposés.')}
            >
              {(candidates || []).map((t) => (
                <MenuItem key={t.id} value={t.id}>{t.nom}</MenuItem>
              ))}
            </TextField>
          )}
          <TextField size="small" label={tr('Commentaire (facultatif)')} value={motif} onChange={(e) => setMotif(e.target.value)} multiline minRows={2} />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{tr('Annuler')}</Button>
        <Button variant="contained" disabled={saving || (decision !== 'levee' && action === 'remplacement' && !remplacantId)} onClick={() => void submit()}>
          {tr('Enregistrer la décision')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export function TeacherAbsencesPage() {
  const { role } = useAuth();
  const { tr } = useI18n();
  const [absences, setAbsences] = useState<AbsenceEnseignant[]>([]);
  const [stats, setStats] = useState<AbsenceEnseignantStats[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deciding, setDeciding] = useState<AbsenceEnseignant | null>(null);
  const [declare, setDeclare] = useState({ dateDebut: today(), dateFin: today(), motif: '' });
  const isTeacher = role === 'A2';
  const isN1 = role === 'N1';
  const [searchParams] = useSearchParams();

  const load = useCallback(async () => {
    try {
      const [list, st] = await Promise.all([
        apiFetch<AbsenceEnseignant[]>('/teacher-absences'),
        isTeacher ? Promise.resolve([]) : apiFetch<AbsenceEnseignantStats[]>('/teacher-absences/stats'),
      ]);
      setAbsences(list);
      setStats(st);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Absences indisponibles.'));
    }
  }, [isTeacher, tr]);

  useEffect(() => {
    void load();
  }, [load]);
  useRealtimeTableSync(['absences_enseignants'], () => void load());

  async function respond(absence: AbsenceEnseignant, reponse: 'present' | 'regulariser') {
    let motif = '';
    if (reponse === 'regulariser') {
      const value = window.prompt(tr('Motif de l’absence :'), '');
      if (!value) return;
      motif = value;
    }
    try {
      await apiFetch(`/teacher-absences/${absence.id}/respond`, { method: 'POST', body: JSON.stringify({ reponse, motif }) });
      setNotice(tr(reponse === 'present' ? 'Présence confirmée : le chef de département est informé.' : 'Absence régularisée : en attente de la décision du chef de département.'));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Action impossible.'));
    }
  }

  async function submitDeclaration() {
    setError(null);
    try {
      const created = await apiFetch<AbsenceEnseignant>('/teacher-absences', { method: 'POST', body: JSON.stringify(declare) });
      setNotice(`${tr('Absence déclarée')} : ${created.seancesIds.length} ${tr('séance(s) concernée(s). Le chef de département est notifié.')}`);
      setDeclare({ ...declare, motif: '' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Déclaration impossible.'));
    }
  }

  async function detect() {
    try {
      const { detectees } = await apiFetch<{ detectees: number }>('/teacher-absences/detect', { method: 'POST' });
      setNotice(`${detectees} ${tr('nouvelle(s) absence(s) présumée(s) détectée(s).')}`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Détection impossible.'));
    }
  }

  const pending = absences.filter((a) => ['presumee', 'declaree', 'regularisee'].includes(a.statut));
  const totals = stats.reduce(
    (acc, s) => ({ total: acc.total + s.total, attente: acc.attente + s.enAttente, injust: acc.injust + s.injustifiees, rempl: acc.rempl + s.remplacees }),
    { total: 0, attente: 0, injust: 0, rempl: 0 },
  );

  return (
    <>
      <PageHeader
        title="Absences des enseignants"
        subtitle={
          isTeacher
            ? 'Déclarez une absence ou répondez à une absence présumée (aucun appel 15 minutes après le début de la séance).'
            : 'Détection automatique à +15 min sans appel, régularisation, décision et remplacement.'
        }
        actions={isN1 ? <Button variant="outlined" onClick={() => void detect()}>{tr('Lancer la détection')}</Button> : undefined}
      />
      {notice && <Alert severity="success" onClose={() => setNotice(null)} sx={{ mb: 2 }}>{notice}</Alert>}
      {error && <Alert severity="error" onClose={() => setError(null)} sx={{ mb: 2 }}>{error}</Alert>}

      {!isTeacher && (
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' }, gap: 2, mb: 2 }}>
          <StatCard label={tr('Absences')} value={totals.total} />
          <StatCard label={tr('En attente de décision')} value={totals.attente} />
          <StatCard label={tr('Non justifiées')} value={totals.injust} />
          <StatCard label={tr('Remplacements')} value={totals.rempl} />
        </Box>
      )}

      {(role === 'N1' || role === 'N2' || role === 'N3') && (
        <MonthlyTeacherAbsenceReport canSend={role === 'N2' || role === 'N3'} initialMonth={searchParams.get('synthese')} />
      )}

      {isTeacher && (
        <Card variant="outlined" sx={{ mb: 2 }}>
          <CardContent>
            <Typography variant="h3" sx={{ mb: 1.5 }}>{tr('Déclarer une absence')}</Typography>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5}>
              <TextField size="small" type="date" label={tr('Du')} InputLabelProps={{ shrink: true }} value={declare.dateDebut} onChange={(e) => setDeclare({ ...declare, dateDebut: e.target.value })} />
              <TextField size="small" type="date" label={tr('Au')} InputLabelProps={{ shrink: true }} value={declare.dateFin} onChange={(e) => setDeclare({ ...declare, dateFin: e.target.value })} />
              <TextField size="small" label={tr('Motif')} value={declare.motif} onChange={(e) => setDeclare({ ...declare, motif: e.target.value })} sx={{ flex: 1 }} />
              <Button variant="contained" disabled={declare.motif.trim().length < 3} onClick={() => void submitDeclaration()}>
                {tr('Déclarer')}
              </Button>
            </Stack>
          </CardContent>
        </Card>
      )}

      {!isTeacher && stats.length > 0 && (
        <Card variant="outlined" sx={{ mb: 2 }}>
          <CardContent>
            <Typography variant="h3" sx={{ mb: 1.5 }}>{tr('Par enseignant')}</Typography>
            <ResponsiveList
              rows={stats}
              getKey={(st) => st.enseignantId}
              columns={[
                { key: 'nom', label: tr('Enseignant'), primary: true, render: (st) => st.enseignantNom },
                { key: 'total', label: tr('Total'), align: 'right', render: (st) => st.total },
                { key: 'just', label: tr('Justifiées'), align: 'right', render: (st) => st.justifiees },
                { key: 'injust', label: tr('Non justifiées'), align: 'right', render: (st) => st.injustifiees },
                { key: 'att', label: tr('En attente'), align: 'right', render: (st) => st.enAttente },
                { key: 'rempl', label: tr('Remplacées'), align: 'right', render: (st) => st.remplacees },
              ]}
            />
          </CardContent>
        </Card>
      )}

      <Card variant="outlined">
        <CardContent>
          <Typography variant="h3" sx={{ mb: 1.5 }}>
            {tr(isTeacher ? 'Mes absences' : 'Absences signalées')} {pending.length > 0 && <Chip size="small" color="warning" label={`${pending.length} ${tr('à traiter')}`} sx={{ ml: 1 }} />}
          </Typography>
          <ResponsiveList
            rows={absences}
            getKey={(a) => a.id}
            empty={tr('Aucune absence enregistrée.')}
            actions={(a) =>
              isTeacher && a.statut === 'presumee' ? (
                <>
                  <Button size="small" variant="outlined" onClick={() => void respond(a, 'present')}>{tr('J’étais présent')}</Button>
                  <Button size="small" variant="contained" onClick={() => void respond(a, 'regulariser')}>{tr('Régulariser')}</Button>
                </>
              ) : isN1 && ['presumee', 'declaree', 'regularisee'].includes(a.statut) ? (
                <Button size="small" variant="contained" onClick={() => setDeciding(a)}>{tr('Décider')}</Button>
              ) : null
            }
            columns={[
              ...(!isTeacher ? [{ key: 'ens', label: tr('Enseignant'), primary: true, render: (a: AbsenceEnseignant) => a.enseignantNom }] : []),
              {
                key: 'seance',
                label: tr('Séance / période'),
                primary: isTeacher,
                render: (a) =>
                  a.seance ? (
                    <>
                      {a.seance.moduleIntitule}
                      <Typography color="text.secondary" sx={{ fontSize: '0.75rem' }}>
                        {a.seance.groupeLibelle} — {a.seance.jour} {a.seance.creneau.debut}, {a.seance.salleCode}
                      </Typography>
                    </>
                  ) : (
                    `${a.dateDebut} → ${a.dateFin} (${a.seancesIds.length} ${tr('séance(s)')})`
                  ),
              },
              { key: 'origine', label: tr('Origine'), render: (a) => tr(a.origine === 'detectee' ? 'Détectée (+15 min)' : 'Déclarée') },
              { key: 'motif', label: tr('Motif'), render: (a) => a.motif || '—' },
              { key: 'statut', label: tr('Statut'), render: (a) => <StatusChip value={a.statut} /> },
              {
                key: 'suite',
                label: tr('Suite'),
                render: (a) => (a.action === 'remplacement' ? `${tr('Remplacé par')} ${a.remplacantNom}` : a.action === 'rattrapage' ? tr('Rattrapage demandé') : '—'),
              },
            ]}
          />
        </CardContent>
      </Card>

      {deciding && (
        <DecisionDialog
          absence={deciding}
          onClose={() => setDeciding(null)}
          onDone={(message) => {
            setDeciding(null);
            setNotice(tr(message));
            void load();
          }}
        />
      )}
    </>
  );
}
