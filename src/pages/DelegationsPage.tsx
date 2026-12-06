import { useCallback, useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormGroup from '@mui/material/FormGroup';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import SupervisorAccountIcon from '@mui/icons-material/SupervisorAccount';
import { Link as RouterLink } from 'react-router-dom';
import {
  DELEGATION_SCOPE_LABELS,
  DELEGATION_SCOPES,
  type Delegation,
  type DelegationScope,
} from '../../shared/types';
import { apiFetch } from '../api';
import { useAuth } from '../auth/AuthProvider';
import { PageHeader } from '../components/PageHeader';
import { useRealtimeTableSync } from '../hooks/useRealtimeTableSync';
import { useI18n } from '../i18n';

interface Candidate {
  id: string;
  nom: string;
  grade: string | null;
}

interface DelegationsResponse {
  delegations: Delegation[];
  candidats: Candidate[];
}

const todayIso = () => new Date().toISOString().slice(0, 10);

export function DelegationsPage() {
  const { role, delegation: acting } = useAuth();
  const { lang, tr } = useI18n();
  const locale = lang === 'ar' ? 'ar-DZ' : lang === 'en' ? 'en-US' : 'fr-FR';
  const [data, setData] = useState<DelegationsResponse>({ delegations: [], candidats: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toRevoke, setToRevoke] = useState<Delegation | null>(null);
  const [form, setForm] = useState({
    delegataireId: '',
    perimetres: [...DELEGATION_SCOPES] as DelegationScope[],
    dateDebut: todayIso(),
    dateFin: '',
    motif: '',
  });

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      setData(await apiFetch<DelegationsResponse>('/delegations'));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Délégations indisponibles.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (role === 'N1' && !acting) void load(false);
  }, [load, role, acting]);

  useRealtimeTableSync(['delegations'], () => {
    void load(true);
  });

  if (role !== 'N1' || acting) {
    return (
      <Alert severity="info">{tr('Seul le chef de département gère les délégations.')}</Alert>
    );
  }

  const fmt = (iso: string | null) => (iso ? new Date(`${iso}T00:00:00`).toLocaleDateString(locale) : tr('sans limite'));
  const allScopes = form.perimetres.length === DELEGATION_SCOPES.length;

  function toggleScope(scope: DelegationScope) {
    setForm((f) => ({
      ...f,
      perimetres: f.perimetres.includes(scope) ? f.perimetres.filter((p) => p !== scope) : [...f.perimetres, scope],
    }));
  }

  async function submit() {
    setSaving(true);
    setError(null);
    try {
      const created = await apiFetch<Delegation>('/delegations', {
        method: 'POST',
        body: JSON.stringify({
          delegataireId: form.delegataireId,
          perimetres: form.perimetres,
          dateDebut: form.dateDebut || undefined,
          dateFin: form.dateFin || null,
          motif: form.motif || null,
        }),
      });
      setSuccess(`${tr('Délégation accordée à')} ${created.delegataireNom}.`);
      setOpen(false);
      setForm((f) => ({ ...f, delegataireId: '', motif: '', dateFin: '' }));
      await load(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Délégation non enregistrée.');
    } finally {
      setSaving(false);
    }
  }

  async function revoke(target: Delegation) {
    setError(null);
    try {
      await apiFetch<Delegation>(`/delegations/${encodeURIComponent(target.id)}/revoke`, { method: 'POST' });
      setSuccess(`${tr('Délégation révoquée pour')} ${target.delegataireNom}.`);
      setToRevoke(null);
      await load(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Révocation impossible.');
    }
  }

  const active = data.delegations.filter((d) => d.statut === 'active');
  const history = data.delegations.filter((d) => d.statut !== 'active');

  const statusChip = (d: Delegation) =>
    d.statut === 'revoquee' ? (
      <Chip size="small" label={tr('Révoquée')} variant="outlined" />
    ) : d.enVigueur ? (
      <Chip size="small" color="success" label={tr('En vigueur')} />
    ) : (
      <Chip size="small" color="warning" variant="outlined" label={d.dateDebut > todayIso() ? tr('À venir') : tr('Expirée')} />
    );

  const row = (d: Delegation, withAction: boolean) => (
    <Card key={d.id} variant="outlined">
      <CardContent sx={{ display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, gap: 2, alignItems: { sm: 'flex-start' } }}>
        <SupervisorAccountIcon color="primary" sx={{ mt: 0.25 }} />
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap">
            <Typography fontWeight={700}>{d.delegataireNom}</Typography>
            {statusChip(d)}
          </Stack>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {tr('Du')} {fmt(d.dateDebut)} {tr('au')} {fmt(d.dateFin)}
            {d.motif ? ` · ${d.motif}` : ''}
          </Typography>
          <Stack direction="row" gap={0.75} flexWrap="wrap" sx={{ mt: 1 }}>
            {d.perimetres.length === DELEGATION_SCOPES.length ? (
              <Chip size="small" color="primary" variant="outlined" label={tr('Tous les droits R2 du chef de département')} />
            ) : (
              d.perimetres.map((p) => <Chip key={p} size="small" variant="outlined" label={tr(DELEGATION_SCOPE_LABELS[p])} />)
            )}
          </Stack>
        </Box>
        {withAction && (
          <Button color="error" variant="outlined" onClick={() => setToRevoke(d)} sx={{ alignSelf: { xs: 'stretch', sm: 'center' } }}>
            {tr('Révoquer')}
          </Button>
        )}
      </CardContent>
    </Card>
  );

  return (
    <Box>
      <PageHeader
        title={tr('Délégations')}
        subtitle={tr('Déléguez tout ou partie de vos droits R2 à votre adjoint chargé de la pédagogie. Chaque action de l’adjoint est tracée à son nom, pour votre compte.')}
        actions={
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setOpen(true)} disabled={!data.candidats.length}>
            {tr('Nouvelle délégation')}
          </Button>
        }
      />

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>{error}</Alert>}
      {success && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setSuccess(null)}>{success}</Alert>}

      {loading ? (
        <Box sx={{ display: 'grid', placeItems: 'center', py: 6 }}>
          <CircularProgress />
        </Box>
      ) : (
        <Stack gap={3}>
          <Box>
            <Typography variant="h3" sx={{ mb: 1.5 }}>
              {tr('Délégations actives')} ({active.length})
            </Typography>
            {active.length === 0 ? (
              <Alert severity="info">{tr('Aucune délégation active. Vous seul exercez les droits R2 du département.')}</Alert>
            ) : (
              <Stack gap={1.5}>{active.map((d) => row(d, true))}</Stack>
            )}
          </Box>

          <Alert severity="info" icon={false}>
            {tr('L’adjoint garde son compte enseignant. Il passe en « mode adjoint » depuis son menu pour agir pour votre compte ; il reçoit aussi vos alertes. Les actions faites par délégation sont visibles dans le')}{' '}
            <RouterLink to="/audit">{tr('journal d’audit')}</RouterLink>.
          </Alert>

          {history.length > 0 && (
            <Box>
              <Typography variant="h3" sx={{ mb: 1.5 }}>
                {tr('Historique')}
              </Typography>
              <Stack gap={1.5}>{history.map((d) => row(d, false))}</Stack>
            </Box>
          )}
        </Stack>
      )}

      <Dialog open={open} onClose={() => !saving && setOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>{tr('Nouvelle délégation')}</DialogTitle>
        <DialogContent>
          <Stack gap={2} sx={{ mt: 1 }}>
            <TextField
              select
              label={tr('Adjoint chargé de la pédagogie')}
              value={form.delegataireId}
              onChange={(e) => setForm((f) => ({ ...f, delegataireId: e.target.value }))}
              helperText={tr('Un enseignant de votre département. Une nouvelle délégation remplace la précédente.')}
              fullWidth
            >
              {data.candidats.map((c) => (
                <MenuItem key={c.id} value={c.id}>
                  {c.nom}
                  {c.grade ? ` · ${c.grade}` : ''}
                </MenuItem>
              ))}
            </TextField>

            <Box>
              <Typography fontWeight={700} sx={{ mb: 0.5 }}>
                {tr('Droits délégués')}
              </Typography>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={allScopes}
                    indeterminate={!allScopes && form.perimetres.length > 0}
                    onChange={() => setForm((f) => ({ ...f, perimetres: allScopes ? [] : [...DELEGATION_SCOPES] }))}
                  />
                }
                label={<strong>{tr('Tous mes droits R2')}</strong>}
              />
              <FormGroup sx={{ pl: 3 }}>
                {DELEGATION_SCOPES.map((scope) => (
                  <FormControlLabel
                    key={scope}
                    control={<Checkbox checked={form.perimetres.includes(scope)} onChange={() => toggleScope(scope)} />}
                    label={tr(DELEGATION_SCOPE_LABELS[scope])}
                  />
                ))}
              </FormGroup>
              <Typography variant="caption" color="text.secondary">
                {tr('L’adjoint peut consulter tout le département ; il ne peut modifier que les domaines cochés. Il ne peut pas déléguer à son tour.')}
              </Typography>
            </Box>

            <Stack direction={{ xs: 'column', sm: 'row' }} gap={2}>
              <TextField
                type="date"
                label={tr('Début')}
                value={form.dateDebut}
                onChange={(e) => setForm((f) => ({ ...f, dateDebut: e.target.value }))}
                InputLabelProps={{ shrink: true }}
                fullWidth
              />
              <TextField
                type="date"
                label={tr('Fin (facultatif)')}
                value={form.dateFin}
                onChange={(e) => setForm((f) => ({ ...f, dateFin: e.target.value }))}
                InputLabelProps={{ shrink: true }}
                inputProps={{ min: form.dateDebut }}
                fullWidth
              />
            </Stack>
            <TextField
              label={tr('Motif (facultatif)')}
              value={form.motif}
              onChange={(e) => setForm((f) => ({ ...f, motif: e.target.value }))}
              placeholder={tr('Ex. : mission à l’étranger, congé, adjoint permanent')}
              fullWidth
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)} disabled={saving}>
            {tr('Annuler')}
          </Button>
          <Button
            variant="contained"
            onClick={() => void submit()}
            disabled={saving || !form.delegataireId || form.perimetres.length === 0}
          >
            {tr('Déléguer')}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(toRevoke)} onClose={() => setToRevoke(null)}>
        <DialogTitle>{tr('Révoquer la délégation ?')}</DialogTitle>
        <DialogContent>
          <Typography>
            {toRevoke?.delegataireNom} {tr('perdra immédiatement les droits délégués. Les actions déjà faites restent dans le journal.')}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setToRevoke(null)}>{tr('Annuler')}</Button>
          <Button color="error" variant="contained" onClick={() => toRevoke && void revoke(toRevoke)}>
            {tr('Révoquer')}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
