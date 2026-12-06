import { useCallback, useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { apiFetch } from '../api';
import { SEMESTER } from '../constants';
import { useI18n } from '../i18n';
import { useRealtimeTableSync } from '../hooks/useRealtimeTableSync';
import { StatCard } from './charts';

interface DepartmentIndicators {
  departement: string;
  seancesPubliees: number;
  seancesBrouillon: number;
  appelsEffectues: number;
  tauxPresence: number;
  absencesEtudiants: number;
  justificatifsEnAttente: number;
  absencesEnseignants: number;
  absencesEnseignantsEnAttente: number;
  remplacements: number;
  emdPublies: number;
  emdBrouillons: number;
  etudiantsEndettes: number;
  heuresComplementaires: number;
  vacataires: number;
}

/** Tableau de bord N1 (son département), N2 (sa faculté) et N3 (l'université). */
export function IndicatorsPanel() {
  const { tr } = useI18n();
  const [rows, setRows] = useState<DepartmentIndicators[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    apiFetch<DepartmentIndicators[]>(`/indicators?semestre=${encodeURIComponent(SEMESTER)}`)
      .then(setRows)
      .catch((err) => setError(err instanceof Error ? err.message : tr('Indicateurs indisponibles.')));
  }, [tr]);
  useEffect(() => {
    load();
  }, [load]);
  useRealtimeTableSync(['presences', 'justificatifs', 'absences_enseignants', 'emds', 'affectations', 'inscriptions_dettes'], load, true, 1500);

  if (error) return <Alert severity="warning" sx={{ mb: 3 }}>{error}</Alert>;
  if (!rows?.length) return null;

  const sum = (key: keyof DepartmentIndicators) => rows.reduce((acc, r) => acc + Number(r[key] || 0), 0);
  const presenceTotal = rows.reduce((acc, r) => acc + r.absencesEtudiants / Math.max(0.0001, 1 - r.tauxPresence), 0);
  const presenceRate = presenceTotal ? 1 - sum('absencesEtudiants') / presenceTotal : 0;

  return (
    <Box sx={{ mb: 3 }}>
      <Typography variant="h2" sx={{ mb: 1.5 }}>{tr('Indicateurs')}</Typography>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' }, gap: 2, mb: 2 }}>
        <StatCard label={tr('Taux de présence')} value={`${Math.round(presenceRate * 100)} %`} helper={`${sum('absencesEtudiants')} ${tr('absence(s) étudiante(s)')}`} />
        <StatCard label={tr('Absences enseignants')} value={sum('absencesEnseignants')} helper={`${sum('absencesEnseignantsEnAttente')} ${tr('en attente')}, ${sum('remplacements')} ${tr('remplacement(s)')}`} />
        <StatCard label={tr('EMD publiés')} value={sum('emdPublies')} helper={`${sum('emdBrouillons')} ${tr('en brouillon')}`} />
        <StatCard label={tr('Heures complémentaires')} value={`${Math.round(sum('heuresComplementaires') * 100) / 100} h`} helper={`${sum('vacataires')} ${tr('vacataire(s)')}, ${sum('etudiantsEndettes')} ${tr('étudiant(s) endetté(s)')}`} />
      </Box>
      {rows.length > 1 && (
        <Card variant="outlined">
          <CardContent>
            <Box sx={{ overflowX: 'auto' }}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>{tr('Département')}</TableCell>
                    <TableCell align="right">{tr('Séances publiées')}</TableCell>
                    <TableCell align="right">{tr('Présence')}</TableCell>
                    <TableCell align="right">{tr('Justificatifs en attente')}</TableCell>
                    <TableCell align="right">{tr('Absences enseignants')}</TableCell>
                    <TableCell align="right">{tr('EMD publiés')}</TableCell>
                    <TableCell align="right">{tr('H. complémentaires')}</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rows.map((r) => (
                    <TableRow key={r.departement}>
                      <TableCell>{r.departement}</TableCell>
                      <TableCell align="right">{r.seancesPubliees}</TableCell>
                      <TableCell align="right">{r.absencesEtudiants + Math.round(r.tauxPresence * 100) > 0 ? `${Math.round(r.tauxPresence * 100)} %` : '—'}</TableCell>
                      <TableCell align="right">{r.justificatifsEnAttente}</TableCell>
                      <TableCell align="right">{r.absencesEnseignants}</TableCell>
                      <TableCell align="right">{r.emdPublies}</TableCell>
                      <TableCell align="right">{r.heuresComplementaires}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Box>
          </CardContent>
        </Card>
      )}
    </Box>
  );
}
