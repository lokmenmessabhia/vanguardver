import { useCallback, useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import FormControlLabel from '@mui/material/FormControlLabel';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import RefreshIcon from '@mui/icons-material/Refresh';
import SupervisorAccountIcon from '@mui/icons-material/SupervisorAccount';
import type { AuditLog, SystemResilienceStatus } from '../../shared/types';
import { apiFetch } from '../api';
import { useAuth } from '../auth/AuthProvider';
import { PageHeader } from '../components/PageHeader';
import { BarChart, ChartHeader, HorizontalBarChart, chartPalette } from '../components/charts';
import { useRealtimeTableSync } from '../hooks/useRealtimeTableSync';
import { useI18n } from '../i18n';
import { AuditDetails, auditActionLabel } from '../components/AuditDetails';

/** Acteur réel, et chef de département pour le compte duquel il a agi (délégation). */
function ActorCell({ log }: { log: AuditLog }) {
  const { tr } = useI18n();
  return (
    <Box>
      <Typography component="span" sx={{ fontWeight: 600, fontSize: '0.85rem' }}>
        {log.acteurNom}
      </Typography>
      {log.pourCompteDeNom && (
        <Box sx={{ mt: 0.25 }}>
          <Chip
            size="small"
            icon={<SupervisorAccountIcon />}
            label={`${tr('Adjoint, pour le compte de')} ${log.pourCompteDeNom}`}
            sx={{ height: 22, fontSize: '0.68rem', maxWidth: '100%' }}
          />
        </Box>
      )}
    </Box>
  );
}

export function AuditPage() {
  const { role } = useAuth();
  const { lang, tr } = useI18n();
  const locale = lang === 'ar' ? 'ar-DZ' : lang === 'en' ? 'en-US' : 'fr-FR';
  const [allLogs, setLogs] = useState<AuditLog[]>([]);
  const [onlyDelegated, setOnlyDelegated] = useState(false);
  const logs = onlyDelegated ? allLogs.filter((log) => log.pourCompteDeNom) : allLogs;
  const [resilience, setResilience] = useState<SystemResilienceStatus>({
    r13Degraded: false,
    progresDegraded: false,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const [auditData, resStatus] = await Promise.all([
        apiFetch<AuditLog[]>('/audit-logs?limit=100'),
        apiFetch<SystemResilienceStatus>('/mock/resilience'),
      ]);
      setLogs(auditData);
      setResilience(resStatus);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Journal indisponible.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  useRealtimeTableSync(['audit_logs'], () => {
    void load(true);
  });

  async function toggleResilience(patch: Partial<SystemResilienceStatus>) {
    setError(null);
    try {
      const next = await apiFetch<SystemResilienceStatus>('/mock/resilience', {
        method: 'POST',
        body: JSON.stringify(patch),
      });
      setResilience(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mise à jour impossible.');
    }
  }

  const actionStats = Object.entries(
    logs.reduce<Record<string, number>>((acc, log) => {
      acc[auditActionLabel(log.action)] = (acc[auditActionLabel(log.action)] || 0) + 1;
      return acc;
    }, {}),
  )
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([label, value], index) => ({
      label,
      value,
      color: [chartPalette.navy, chartPalette.azure, chartPalette.green, chartPalette.amber, chartPalette.red, chartPalette.muted][
        index % 6
      ],
    }));

  const today = new Date();
  const activityByDay = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (6 - index));
    const key = date.toISOString().slice(0, 10);
    return {
      label: date.toLocaleDateString(locale, { weekday: 'short' }).replace('.', ''),
      value: logs.filter((log) => log.createdAt.slice(0, 10) === key).length,
      color: index === 6 ? chartPalette.red : chartPalette.azure,
    };
  });

  return (
    <>
      <PageHeader
        title="Traçabilité & résilience"
        subtitle="Journal horodaté des actions de validation et simulation du mode dégradé des API externes."
        actions={
          <Button variant="outlined" startIcon={<RefreshIcon />} onClick={() => void load(false)}>
            {tr('Actualiser')}
          </Button>
        }
      />

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Card sx={{ mb: 3 }}>
        <CardContent>
          <Typography variant="h3" gutterBottom>
            {tr('Résilience des intégrations externes (R13 & PROGRES)')}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {tr('Activez une panne simulée pour vérifier que R2 Pédagogie reste utilisable en mode dégradé avec un message clair et sans perte ni doublon.')}
          </Typography>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={3}>
            <FormControlLabel
              control={
                <Switch
                  checked={resilience.r13Degraded}
                  onChange={(_e, checked) => void toggleResilience({ r13Degraded: checked })}
                  disabled={!['N1', 'N2', 'N3'].includes(role || '')}
                />
              }
              label={tr('Simuler panne API R13 Salles (mode dégradé)')}
            />
            <FormControlLabel
              control={
                <Switch
                  checked={resilience.progresDegraded}
                  onChange={(_e, checked) => void toggleResilience({ progresDegraded: checked })}
                  disabled={!['N1', 'N2', 'N3'].includes(role || '')}
                />
              }
              label={tr('Simuler panne API PROGRES (mode dégradé)')}
            />
          </Stack>
          {(resilience.r13Degraded || resilience.progresDegraded) && (
            <Alert severity="warning" sx={{ mt: 2 }}>
              {tr('Mode dégradé actif')}:{' '}
              {[
                resilience.r13Degraded ? tr('R13 (vérification locale)') : '',
                resilience.progresDegraded ? tr('PROGRES (file idempotente)') : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </Alert>
          )}
        </CardContent>
      </Card>

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1.1fr) minmax(0, 1fr)' },
          gap: 2,
          mb: 3,
        }}
      >
        <Card>
          <CardContent>
            <ChartHeader
              title={tr('Audit des 7 derniers jours')}
              subtitle={tr('Actions horodatées, jour par jour.')}
            />
            <BarChart data={activityByDay} height={190} />
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <ChartHeader
              title={tr('Actions les plus fréquentes')}
              subtitle={tr('Six actions les plus enregistrées.')}
            />
            {actionStats.length > 0 ? (
              <HorizontalBarChart data={actionStats} />
            ) : (
              <Typography variant="body2" color="text.secondary" sx={{ py: 4, textAlign: 'center' }}>
                {tr('Aucune action enregistrée.')}
              </Typography>
            )}
          </CardContent>
        </Card>
      </Box>

      <Card>
        <CardContent>
          <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1} sx={{ mb: 2 }}>
            <Typography variant="h3">
              {tr('Journal d’audit horodaté')} ({logs.length})
            </Typography>
            <FormControlLabel
              control={<Switch checked={onlyDelegated} onChange={(e) => setOnlyDelegated(e.target.checked)} />}
              label={tr('Actions faites par délégation')}
            />
          </Stack>
          {loading ? (
            <Box sx={{ display: 'grid', placeItems: 'center', py: 6 }}>
              <CircularProgress />
            </Box>
          ) : logs.length === 0 ? (
            <Alert severity="info">{tr('Aucune entrée d’audit dans votre périmètre.')}</Alert>
          ) : (
            <>
              <Box sx={{ display: { xs: 'grid', md: 'none' }, gap: 1.25 }}>
                {logs.map((log) => {
                  const when = new Date(log.createdAt);
                  return (
                    <Box
                      key={log.id}
                      sx={{
                        p: 1.5,
                        border: '1px solid',
                        borderColor: 'divider',
                        borderRadius: 2,
                        backgroundColor: '#fff',
                      }}
                    >
                      <Stack
                        direction="row"
                        justifyContent="space-between"
                        alignItems="flex-start"
                        spacing={1}
                      >
                        <Chip
                          label={tr(auditActionLabel(log.action))}
                          size="small"
                          variant="outlined"
                          color="primary"
                          sx={{ height: 22, fontSize: '0.68rem', maxWidth: '62%' }}
                        />
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          sx={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}
                        >
                          {when.toLocaleDateString(locale)} ·{' '}
                          {when.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}
                        </Typography>
                      </Stack>
                      <Box sx={{ mt: 0.75 }}>
                        <ActorCell log={log} />
                      </Box>
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{ display: 'block', wordBreak: 'break-all' }}
                      >
                        {log.entite} · {log.entiteId}
                      </Typography>
                      {log.metadata && Object.keys(log.metadata).length > 0 && (
                        <Box sx={{ mt: 0.75 }}>
                          <AuditDetails metadata={log.metadata} compact />
                        </Box>
                      )}
                    </Box>
                  );
                })}
              </Box>
              <Box sx={{ display: { xs: 'none', md: 'block' }, overflowX: 'auto' }}>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>{tr('Horodatage')}</TableCell>
                      <TableCell>{tr('Action')}</TableCell>
                      <TableCell>{tr('Acteur')}</TableCell>
                      <TableCell>{tr('Entité')}</TableCell>
                      <TableCell>{tr('Détails')}</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {logs.map((log) => (
                      <TableRow key={log.id}>
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>
                          {new Date(log.createdAt).toLocaleString(locale)}
                        </TableCell>
                        <TableCell>
                          <Chip label={tr(auditActionLabel(log.action))} size="small" variant="outlined" color="primary" />
                        </TableCell>
                        <TableCell>
                          <ActorCell log={log} />
                        </TableCell>
                        <TableCell>
                          {log.entite} · {log.entiteId}
                        </TableCell>
                        <TableCell>
                          <AuditDetails metadata={log.metadata} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Box>
            </>
          )}
        </CardContent>
      </Card>
    </>
  );
}
