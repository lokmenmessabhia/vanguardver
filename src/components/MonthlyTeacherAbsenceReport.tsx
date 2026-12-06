import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import SendIcon from '@mui/icons-material/Send';
import { apiFetch } from '../api';
import { useI18n } from '../i18n';
import { createOfficialPdf, drawTable } from '../utils/pdf';
import { ResponsiveList } from './ResponsiveList';
import { StatCard } from './charts';

interface Counts {
  absences: number;
  seances: number;
  confirmees: number;
  levees: number;
  enAttente: number;
  remplacees: number;
  rattrapees: number;
}
interface DeptLine extends Counts {
  departement: string;
  enseignants: number;
}
interface TeacherLine extends Counts {
  enseignantId: string;
  enseignantNom: string;
  departement: string;
}
interface Report {
  mois: string;
  perimetre: string;
  totaux: Counts & { enseignants: number };
  departements: DeptLine[];
  enseignants: TeacherLine[];
}

function previousMonth(): string {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** AE-08 : synthèse mensuelle des absences d'enseignants (N1 : département ; N2 : faculté ; N3 : université). */
export function MonthlyTeacherAbsenceReport({ canSend, initialMonth }: { canSend: boolean; initialMonth?: string | null }) {
  const { tr } = useI18n();
  const [mois, setMois] = useState(initialMonth && /^\d{4}-\d{2}$/.test(initialMonth) ? initialMonth : previousMonth());
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!/^\d{4}-\d{2}$/.test(mois)) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    apiFetch<Report>(`/teacher-absences/monthly?mois=${mois}`)
      .then((data) => !cancelled && setReport(data))
      .catch((err) => !cancelled && setError(err instanceof Error ? err.message : tr('Synthèse indisponible.')))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mois]);

  async function downloadPdf() {
    if (!report) return;
    const t = report.totaux;
    const { pdf, y, margin, width } = await createOfficialPdf({
      code: 'AE-08',
      title: `Synthèse mensuelle des absences d’enseignants — ${report.mois}`,
      subtitle: `${report.perimetre} | ${t.absences} absence(s), ${t.seances} séance(s), ${t.confirmees} confirmée(s), ${t.enAttente} en attente`,
      orientation: 'landscape',
    });
    const usable = width - margin * 2;
    const head = ['Absences', 'Séances', 'Confirmées', 'Levées', 'En attente', 'Remplacées', 'Rattrapées'];
    const nums = (c: Counts) => [c.absences, c.seances, c.confirmees, c.levees, c.enAttente, c.remplacees, c.rattrapees].map(String);
    let end = drawTable(pdf, {
      x: margin,
      y,
      widths: [usable * 0.3, ...Array(7).fill((usable * 0.7) / 7)],
      header: ['Département', ...head],
      rows: [...report.departements.map((d) => [d.departement, ...nums(d)]), ['Total', ...nums(t)]],
    });
    end = drawTable(pdf, {
      x: margin,
      y: end + 8,
      widths: [usable * 0.2, usable * 0.2, ...Array(7).fill((usable * 0.6) / 7)],
      header: ['Enseignant', 'Département', ...head],
      rows: report.enseignants.map((e) => [e.enseignantNom, e.departement, ...nums(e)]),
    });
    pdf.save(`AE-08_absences_enseignants_${report.mois}.pdf`);
  }

  async function sendNow() {
    setSending(true);
    setError(null);
    try {
      const { envoyes } = await apiFetch<{ envoyes: number }>('/teacher-absences/monthly/send', {
        method: 'POST',
        body: JSON.stringify({ mois }),
      });
      setNotice(envoyes ? `${tr('Synthèse envoyée au(x) doyen(s)')} : ${envoyes}` : tr('La synthèse de ce mois a déjà été envoyée.'));
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Envoi impossible.'));
    } finally {
      setSending(false);
    }
  }

  const t = report?.totaux;
  return (
    <Card variant="outlined" sx={{ mb: 2 }}>
      <CardContent>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} justifyContent="space-between" alignItems={{ md: 'center' }} sx={{ mb: 2 }}>
          <Box>
            <Typography variant="h3">{tr('Synthèse mensuelle')}</Typography>
            <Typography variant="body2" color="text.secondary">
              {tr('Envoyée automatiquement au doyen au début de chaque mois (notification et e-mail).')}
            </Typography>
          </Box>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <TextField
              type="month"
              size="small"
              label={tr('Mois')}
              value={mois}
              onChange={(e) => setMois(e.target.value)}
              slotProps={{ inputLabel: { shrink: true } }}
            />
            <Button variant="outlined" startIcon={<PictureAsPdfIcon />} onClick={() => void downloadPdf()} disabled={!report || loading}>
              {tr('PDF')}
            </Button>
            {canSend && (
              <Button variant="contained" color="success" startIcon={<SendIcon />} onClick={() => void sendNow()} disabled={sending || loading}>
                {tr('Envoyer au doyen')}
              </Button>
            )}
          </Stack>
        </Stack>
        {notice && <Alert severity="success" onClose={() => setNotice(null)} sx={{ mb: 2 }}>{notice}</Alert>}
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {loading || !t ? (
          <Skeleton variant="rounded" height={120} />
        ) : t.absences === 0 ? (
          <Typography color="text.secondary">{tr('Aucune absence d’enseignant ce mois-ci.')}</Typography>
        ) : (
          <Stack spacing={2}>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' }, gap: 2 }}>
              <StatCard label={tr('Absences')} value={t.absences} />
              <StatCard label={tr('Confirmées')} value={t.confirmees} />
              <StatCard label={tr('En attente de décision')} value={t.enAttente} />
              <StatCard label={tr('Remplacements')} value={t.remplacees} />
            </Box>
            {report!.departements.length > 1 && (
              <ResponsiveList
                rows={report!.departements}
                getKey={(d) => d.departement}
                columns={[
                  { key: 'd', label: tr('Département'), primary: true, render: (d) => d.departement },
                  { key: 'a', label: tr('Absences'), align: 'right', render: (d) => d.absences },
                  { key: 'c', label: tr('Confirmées'), align: 'right', render: (d) => d.confirmees },
                  { key: 'p', label: tr('En attente'), align: 'right', render: (d) => d.enAttente },
                  { key: 'r', label: tr('Remplacées'), align: 'right', render: (d) => d.remplacees },
                ]}
              />
            )}
            <ResponsiveList
              rows={report!.enseignants}
              getKey={(e) => e.enseignantId}
              columns={[
                { key: 'n', label: tr('Enseignant'), primary: true, render: (e) => e.enseignantNom },
                { key: 'd', label: tr('Département'), render: (e) => e.departement },
                { key: 'a', label: tr('Absences'), align: 'right', render: (e) => e.absences },
                { key: 's', label: tr('Séances'), align: 'right', render: (e) => e.seances },
                { key: 'c', label: tr('Confirmées'), align: 'right', render: (e) => e.confirmees },
                { key: 'p', label: tr('En attente'), align: 'right', render: (e) => e.enAttente },
              ]}
            />
          </Stack>
        )}
      </CardContent>
    </Card>
  );
}
