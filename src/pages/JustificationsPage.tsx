import { useCallback, useEffect, useState } from 'react';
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
import MenuItem from '@mui/material/MenuItem';
import Snackbar from '@mui/material/Snackbar';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Tabs from '@mui/material/Tabs';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import CheckIcon from '@mui/icons-material/Check';
import CloseIcon from '@mui/icons-material/Close';
import DownloadIcon from '@mui/icons-material/Download';
import GavelIcon from '@mui/icons-material/Gavel';
import RateReviewIcon from '@mui/icons-material/RateReview';
import PrintIcon from '@mui/icons-material/Print';
import SendIcon from '@mui/icons-material/Send';
import TuneIcon from '@mui/icons-material/Tune';
import { useSearchParams } from 'react-router-dom';
import { jsPDF } from 'jspdf';
import type {
  ExclusionCandidate,
  ExclusionCase,
  Group,
  GroupAttendanceReport,
  Justification,
  Module,
} from '../../shared/types';
import { apiFetch, downloadWithAuth } from '../api';
import { useAuth } from '../auth/AuthProvider';
import { PageHeader } from '../components/PageHeader';
import { StatusChip } from '../components/StatusChip';
import { WorkflowTimeline } from '../components/WorkflowTimeline';
import { ReviewQueueDialog, type ReviewContext, type ReviewDecision } from '../components/ReviewQueueDialog';
import { ChartHeader, DonutChart, HorizontalBarChart, chartPalette } from '../components/charts';
import { brand } from '../theme';
import { useRealtimeTableSync } from '../hooks/useRealtimeTableSync';
import { formatLongDate } from '../utils/date';
import { useI18n } from '../i18n';

interface Catalog {
  modules: Module[];
  groups: Group[];
}

function pdfText(value: string): string {
  return value
    .replace(/[’‘]/g, "'")
    .replace(/[–—]/g, '-')
    .replace(/·/g, '|')
    .replace(/\u00a0/g, ' ');
}

/** RG-12 : seuil exprimé en nombre d'absences (les anciens dossiers gardent un ratio). */
function formatSeuil(seuil: number): string {
  return seuil > 0 && seuil < 1 ? `${Math.round(seuil * 100)} %` : `${seuil} abs.`;
}

function formatDecisionDate(value: string | undefined, locale: string): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'short' }).format(date);
}

async function loadLogoDataUrl(): Promise<string> {
  const response = await fetch('/logo-ubma-pdf.png');
  if (!response.ok) throw new Error('Impossible de charger le logo institutionnel.');
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Impossible de lire le logo institutionnel.'));
    };
    reader.onerror = () => reject(new Error('Impossible de lire le logo institutionnel.'));
    reader.readAsDataURL(blob);
  });
}

function drawDecisionPdfHeader(pdf: jsPDF, logo: string, tr: (text: string) => string): void {
  const margin = 16;
  pdf.addImage(logo, 'PNG', margin, 12, 25, 25);
  pdf.setTextColor(14, 59, 36);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(14);
  pdf.text(pdfText(tr('Université Badji Mokhtar Annaba')), 46, 20);
  pdf.setTextColor(82, 100, 122);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.text('PUI | R2 Pédagogie | UBMA | UNISOL', 46, 27);
  pdf.setFontSize(8);
  pdf.text(pdfText(tr('DOCUMENT OFFICIEL')), 46, 33);
  pdf.setDrawColor(14, 59, 36);
  pdf.setLineWidth(0.8);
  pdf.line(margin, 43, pdf.internal.pageSize.getWidth() - margin, 43);
}

async function downloadExclusionDecisionPdf(
  exclusion: ExclusionCase,
  tr: (text: string) => string,
  locale: string,
): Promise<void> {
  const logo = await loadLogoDataUrl();
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;
  const contentBottom = pageHeight - 21;
  const confirmed = exclusion.statut === 'confirmee';
  const statusLabel = tr(confirmed ? 'Exclusion confirmée' : 'Proposition rejetée');
  const sectionWidth = (contentWidth - 6) / 2;
  let y = 49;

  drawDecisionPdfHeader(pdf, logo, tr);
  pdf.setTextColor(82, 100, 122);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.text(pdfText(tr('Décision relative à une procédure d’exclusion')).toUpperCase(), margin, y);
  y += 9;
  pdf.setTextColor(14, 59, 36);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(18);
  pdf.text(pdfText(statusLabel), margin, y);
  y += 8;

  pdf.setFillColor(confirmed ? 255 : 241, confirmed ? 242 : 245, confirmed ? 240 : 249);
  pdf.setDrawColor(confirmed ? 189 : 100, confirmed ? 53 : 116, confirmed ? 43 : 139);
  pdf.roundedRect(margin, y, contentWidth, 29, 2, 2, 'FD');
  pdf.setTextColor(82, 100, 122);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.text(pdfText(tr('Étudiant concerné')).toUpperCase(), margin + 6, y + 8);
  pdf.setTextColor(23, 40, 63);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(16);
  pdf.text(pdfText(exclusion.etudiantNom), margin + 6, y + 16);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.text(`${pdfText(tr('Identifiant étudiant'))} : ${pdfText(exclusion.etudiantId)}`, margin + 6, y + 23);
  y += 36;

  const detailCards = [
    ['Module', exclusion.moduleIntitule],
    ['Département', exclusion.departement],
    ['Faculté', exclusion.faculte],
    ['Taux d’absences injustifiées', `${Math.round(exclusion.tauxInjustifie * 100)} % | ${tr('seuil')} ${formatSeuil(exclusion.seuil)}`],
    ['Décision prise par', exclusion.decidedBy || '—'],
    ['Date de décision', formatDecisionDate(exclusion.decidedAt, locale)],
  ] as const;

  detailCards.forEach(([label, value], index) => {
    const row = Math.floor(index / 2);
    const column = index % 2;
    const x = margin + column * (sectionWidth + 6);
    const cardY = y + row * 24;
    pdf.setFillColor(247, 249, 252);
    pdf.setDrawColor(223, 230, 239);
    pdf.roundedRect(x, cardY, sectionWidth, 20, 2, 2, 'FD');
    pdf.setTextColor(102, 117, 138);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    pdf.text(pdfText(tr(label)).toUpperCase(), x + 4, cardY + 6);
    pdf.setTextColor(23, 40, 63);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9);
    const lines = pdf.splitTextToSize(pdfText(value || '—'), sectionWidth - 8).slice(0, 2);
    pdf.text(lines, x + 4, cardY + 13);
  });
  y += 76;

  const drawContinuationHeader = () => {
    pdf.addPage();
    drawDecisionPdfHeader(pdf, logo, tr);
    y = 49;
  };
  const drawParagraphSection = (label: string, value: string | undefined) => {
    const lines = pdf.splitTextToSize(pdfText(value || '—'), contentWidth - 10);
    let offset = 0;
    while (offset < lines.length) {
      if (y + 22 > contentBottom) drawContinuationHeader();
      const lineHeight = 4.5;
      const maxLines = Math.max(1, Math.floor((contentBottom - y - 16) / lineHeight));
      const content = lines.slice(offset, offset + maxLines);
      const boxHeight = 14 + content.length * lineHeight;
      pdf.setFillColor(247, 249, 252);
      pdf.setDrawColor(223, 230, 239);
      pdf.roundedRect(margin, y, contentWidth, boxHeight, 2, 2, 'FD');
      pdf.setTextColor(14, 59, 36);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9);
      pdf.text(pdfText(tr(label)), margin + 5, y + 6);
      pdf.setTextColor(23, 40, 63);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9);
      pdf.text(content, margin + 5, y + 12);
      y += boxHeight + 5;
      offset += content.length;
      if (offset < lines.length) drawContinuationHeader();
    }
  };

  drawParagraphSection('Avis du chef de département', exclusion.avisN1);
  drawParagraphSection('Motif de la décision', exclusion.motifN2);

  if (exclusion.verificationCode) {
    if (y + 38 > contentBottom) drawContinuationHeader();
    pdf.setFillColor(255, 255, 255);
    pdf.setDrawColor(223, 230, 239);
    pdf.roundedRect(margin, y, contentWidth, 35, 2, 2, 'FD');
    pdf.setTextColor(102, 117, 138);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    pdf.text(pdfText(tr('Référence de vérification')).toUpperCase(), margin + 5, y + 8);
    pdf.setTextColor(14, 59, 36);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(14);
    pdf.text(pdfText(exclusion.verificationCode), margin + 5, y + 17);
    pdf.setTextColor(82, 100, 122);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    pdf.text(pdfText(tr('Vérifier l’authenticité de cette décision avec le code ou le QR.')), margin + 5, y + 25);
    if (exclusion.verificationQrDataUrl) {
      pdf.addImage(exclusion.verificationQrDataUrl, 'PNG', pageWidth - margin - 30, y + 2.5, 30, 30);
    }
    y += 40;
  }

  const generatedAt = formatDecisionDate(new Date().toISOString(), locale);
  const pageCount = pdf.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    pdf.setPage(page);
    pdf.setDrawColor(223, 230, 239);
    pdf.line(margin, pageHeight - 16, pageWidth - margin, pageHeight - 16);
    pdf.setTextColor(113, 129, 152);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    pdf.text(`${pdfText(tr('Document généré depuis la plateforme PUI · R2 Pédagogie'))} | ${pdfText(generatedAt)}`, margin, pageHeight - 10);
    pdf.text(`${page} / ${pageCount}`, pageWidth - margin, pageHeight - 10, { align: 'right' });
  }

  const filenameName = exclusion.etudiantNom
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
  pdf.save(`decision-exclusion-${filenameName || 'etudiant'}.pdf`);
}

export function JustificationsPage() {
  const { role } = useAuth();
  const { lang, tr } = useI18n();
  const locale = lang === 'ar' ? 'ar-DZ' : lang === 'en' ? 'en-US' : 'fr-FR';
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = Number(searchParams.get('tab'));
  const urlTab = searchParams.has('tab') && Number.isInteger(tabParam) && tabParam >= 0 && tabParam <= 3 ? tabParam : null;
  const [tab, setTabState] = useState(urlTab ?? 0);
  // Lien profond /justificatifs?tab=0|1|2|3 (depuis le cockpit « Aujourd'hui »).
  useEffect(() => {
    if (urlTab !== null) setTabState(urlTab);
  }, [urlTab]);
  const setTab = useCallback(
    (next: number) => {
      setTabState(next);
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev);
          params.set('tab', String(next));
          return params;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );
  const [items, setItems] = useState<Justification[]>([]);
  const [catalog, setCatalog] = useState<Catalog>({ modules: [], groups: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Justification | null>(null);
  const [decision, setDecision] = useState<'accepte' | 'refuse'>('accepte');
  const [motif, setMotif] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [snackbar, setSnackbar] = useState<string | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);

  // Thresholds (P-05)
  const [thresholds, setThresholds] = useState<Record<string, number>>({});
  const [savingThresholdId, setSavingThresholdId] = useState<string | null>(null);

  // Group report (P-06 / P-08)
  const [reportGroupId, setReportGroupId] = useState('');
  const [reportModuleId, setReportModuleId] = useState('');
  const [report, setReport] = useState<GroupAttendanceReport | null>(null);
  const [reportLoading, setReportLoading] = useState(false);

  // Exclusions (W3 / P-07)
  const [candidates, setCandidates] = useState<ExclusionCandidate[]>([]);
  const [cases, setCases] = useState<ExclusionCase[]>([]);
  const [proposeTarget, setProposeTarget] = useState<ExclusionCandidate | null>(null);
  const [avisN1, setAvisN1] = useState('');
  const [decideTarget, setDecideTarget] = useState<ExclusionCase | null>(null);
  const [exclDecision, setExclDecision] = useState<'confirmee' | 'rejetee'>('confirmee');
  const [motifN2, setMotifN2] = useState('');
  const [pdfGeneratingId, setPdfGeneratingId] = useState<string | null>(null);

  const loadAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const [justs, cat, excl] = await Promise.all([
        apiFetch<Justification[]>('/justifications'),
        apiFetch<Catalog>('/catalog'),
        apiFetch<{ candidates: ExclusionCandidate[]; cases: ExclusionCase[] }>('/exclusions'),
      ]);
      setItems(justs);
      setCatalog(cat);
      const nextThresholds: Record<string, number> = {};
      for (const m of cat.modules) nextThresholds[m.id] = m.seuilAbsences;
      setThresholds(nextThresholds);
      if (cat.groups.length) {
        setReportGroupId((cur) => cur || cat.groups[0].id);
      }
      setCandidates(excl.candidates);
      setCases(excl.cases);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Impossible de charger les données.'));
    } finally {
      if (!silent) setLoading(false);
    }
  }, [tr]);

  useEffect(() => {
    void loadAll(false);
  }, [loadAll]);

  useRealtimeTableSync(
    ['justificatifs', 'presences', 'seances', 'modules', 'audit_logs'],
    () => {
      void loadAll(true);
    },
  );

  const loadReport = useCallback(async () => {
    if (!reportGroupId) return;
    setReportLoading(true);
    try {
      const qs = reportModuleId ? `?moduleId=${encodeURIComponent(reportModuleId)}` : '';
      const data = await apiFetch<GroupAttendanceReport>(
        `/groups/${reportGroupId}/attendance-report${qs}`,
      );
      setReport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rapport indisponible.');
    } finally {
      setReportLoading(false);
    }
  }, [reportGroupId, reportModuleId, tr]);

  useEffect(() => {
    if (tab === 2 && reportGroupId) {
      void loadReport();
    }
  }, [tab, reportGroupId, reportModuleId, loadReport]);

  const pending = items.filter((item) => item.statut === 'en_attente');
  const processed = items.filter((item) => item.statut !== 'en_attente');
  const canDecide = role === 'N1';
  // File de revue : les plus anciens dépôts d'abord.
  const reviewItems = [...pending].sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));

  // Lien profond /justificatifs?review=1 : ouvre la revue rapide une fois les données chargées.
  const wantsReview = searchParams.get('review') === '1';
  useEffect(() => {
    if (wantsReview && !loading && pending.length > 0) setReviewOpen(true);
  }, [wantsReview, loading, pending.length]);

  function closeReview() {
    setReviewOpen(false);
    if (searchParams.has('review')) {
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev);
          params.delete('review');
          return params;
        },
        { replace: true },
      );
    }
  }

  async function decideFromQueue(item: Justification, statut: ReviewDecision, reviewMotif: string) {
    // Pas de mise à jour optimiste : en cas d'erreur, le dossier reste affiché et la file n'avance pas.
    await apiFetch(`/justifications/${item.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ statut, motif: reviewMotif }),
    });
    setItems((prev) =>
      prev.map((entry) =>
        entry.id === item.id ? { ...entry, statut, motif: reviewMotif, decidedAt: new Date().toISOString() } : entry,
      ),
    );
    setSnackbar(tr(statut === 'accepte' ? 'Justificatif accepté et étudiant notifié.' : 'Justificatif refusé et étudiant notifié.'));
    void loadAll(true);
  }

  function reviewContext(item: Justification): ReviewContext | null {
    const module = catalog.modules.find((m) => m.id === item.moduleId);
    const candidate = candidates.find((c) => c.etudiantId === item.etudiantId && c.moduleId === item.moduleId);
    if (!module && !candidate) return null;
    return {
      seuil: candidate?.seuil ?? module?.seuilAbsences,
      absencesInjustifiees: candidate?.absencesInjustifiees,
    };
  }
  const accepted = items.filter((item) => item.statut === 'accepte').length;
  const refused = items.filter((item) => item.statut === 'refuse').length;
  const moduleStats = Object.entries(
    items.reduce<Record<string, number>>((acc, item) => {
      acc[item.moduleIntitule] = (acc[item.moduleIntitule] || 0) + 1;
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

  async function submitDecision() {
    if (!selected) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch(`/justifications/${selected.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ statut: decision, motif }),
      });
      setSelected(null);
      setMotif('');
      setSnackbar(tr(
        decision === 'accepte'
          ? 'Justificatif accepté et étudiant notifié.'
          : 'Justificatif refusé et étudiant notifié.',
      ));
      await loadAll(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Décision impossible.'));
    } finally {
      setSubmitting(false);
    }
  }

  function openDecision(item: Justification, value: 'accepte' | 'refuse') {
    setSelected(item);
    setDecision(value);
    setMotif(value === 'accepte' ? 'Justificatif conforme.' : '');
  }

  async function saveThreshold(moduleId: string) {
    const count = thresholds[moduleId];
    if (!count || count < 1 || count > 50) {
      setError(tr('Le seuil doit être compris entre 1 et 50 absences.'));
      return;
    }
    setSavingThresholdId(moduleId);
    setError(null);
    try {
      await apiFetch(`/modules/${moduleId}/threshold`, {
        method: 'PATCH',
        body: JSON.stringify({ seuilAbsences: count }),
      });
      setSnackbar(`${tr('Seuil du module')} ${moduleId} ${tr('mis à jour')} (${count} ${tr('absences')}).`);
      await loadAll(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Modification du seuil impossible.'));
    } finally {
      setSavingThresholdId(null);
    }
  }

  async function submitExclusionProposal() {
    if (!proposeTarget) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch('/exclusions', {
        method: 'POST',
        body: JSON.stringify({
          etudiantId: proposeTarget.etudiantId,
          moduleId: proposeTarget.moduleId,
          groupeId: proposeTarget.groupeId,
          avis: avisN1,
        }),
      });
      setProposeTarget(null);
      setAvisN1('');
      setSnackbar(tr('Proposition d’exclusion transmise au Doyen (N2).'));
      await loadAll(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Instruction impossible.'));
    } finally {
      setSubmitting(false);
    }
  }

  async function submitExclusionDecision() {
    if (!decideTarget) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<{ exclusion: ExclusionCase; progresWarning?: string }>(
        `/exclusions/${decideTarget.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ decision: exclDecision, motif: motifN2 }),
        },
      );
      setDecideTarget(null);
      setMotifN2('');
      setSnackbar(tr(
        res.progresWarning ||
          (exclDecision === 'confirmee'
            ? 'Exclusion confirmée, QR généré et transmise à PROGRES.'
            : 'Proposition d’exclusion rejetée.'),
      ));
      await loadAll(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Décision impossible.'));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDownloadExclusionDecisionPdf(exclusion: ExclusionCase) {
    setPdfGeneratingId(exclusion.id);
    setError(null);
    try {
      await downloadExclusionDecisionPdf(exclusion, tr, locale);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Génération du PDF impossible.'));
    } finally {
      setPdfGeneratingId(null);
    }
  }

  async function transmitGroupToProgres(caseId?: string) {
    setError(null);
    try {
      const res = await apiFetch<{ message: string }>('/progres/transmit-absences', {
        method: 'POST',
        body: JSON.stringify({
          caseId,
          groupId: reportGroupId || undefined,
          moduleId: reportModuleId || undefined,
        }),
      });
      setSnackbar(tr(res.message));
      await loadAll(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Transmission PROGRES impossible.'));
    }
  }

  if (loading) {
    return (
      <Box sx={{ display: 'grid', placeItems: 'center', py: 8 }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <>
      <PageHeader
        title="Justificatifs & assiduité"
        subtitle="Validation W2, seuils (P-05), rapport de jury (P-06) et exclusions W3 (N1 → N2 → PROGRES)."
        actions={
          pending.length > 0 ? (
            <Button variant="contained" startIcon={<RateReviewIcon />} onClick={() => setReviewOpen(true)}>
              {tr('Revue rapide')} ({pending.length})
            </Button>
          ) : undefined
        }
      />
      {!canDecide && (
        <Alert severity="info" sx={{ mb: 2 }} className="no-print">
          {tr('Votre profil')} ({role}) {tr('consulte la file en lecture seule')}
          {role === 'N2' ? ` ${tr('et confirme/rejette les propositions d’exclusion (W3).')}` : '.'}
        </Alert>
      )}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1fr) minmax(0, 1.3fr)' },
          gap: 2,
          mb: 3,
        }}
      >
        <Card>
          <CardContent>
            <ChartHeader
              title={tr('État des justificatifs')}
              subtitle={tr('File de validation N1.')}
            />
            <DonutChart
              segments={[
                { label: tr('En attente'), value: pending.length, color: brand.amber },
                { label: tr('Acceptés'), value: accepted, color: brand.green },
                { label: tr('Refusés'), value: refused, color: brand.red },
              ]}
              centerValue={items.length}
              centerLabel={tr('dossiers')}
            />
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <ChartHeader
                title={tr('Justificatifs par module')}
                subtitle={tr('Modules les plus concernés par les dépôts.')}
            />
            {moduleStats.length > 0 ? (
              <HorizontalBarChart data={moduleStats} />
            ) : (
              <Typography variant="body2" color="text.secondary" sx={{ py: 4, textAlign: 'center' }}>
                {tr('Aucun justificatif enregistré.')}
              </Typography>
            )}
          </CardContent>
        </Card>
      </Box>

      <Tabs
        value={tab}
        onChange={(_e, next: number) => setTab(next)}
        variant="scrollable"
        scrollButtons="auto"
        sx={{ mb: 3, borderBottom: '1px solid', borderColor: 'divider' }}
        className="no-print"
      >
        <Tab label={`${tr('Justificatifs W2')} (${pending.length})`} />
        <Tab label={tr('Seuils (P-05)')} />
        <Tab label={tr('Rapport d’assiduité (P-06)')} />
        <Tab label={`${tr('Exclusions W3')} (${cases.length + candidates.length})`} />
      </Tabs>

      {tab === 0 && (
        <>
          <Typography variant="h2" sx={{ mb: 2 }}>
            {tr('En attente')} ({pending.length})
          </Typography>
          <Stack spacing={1.5} sx={{ mb: 4 }}>
            {pending.map((item) => (
              <Card key={item.id}>
                <CardContent>
                  <Stack spacing={2}>
                    <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} justifyContent="space-between">
                      <Box>
                        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                          <Typography variant="h3">{item.etudiantNom}</Typography>
                          <StatusChip value={item.statut} />
                        </Stack>
                        <Typography color="text.secondary">
                          {item.moduleIntitule} · {tr('séance du')} {formatLongDate(item.seanceDate, locale)}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {tr('Déposé le')} {new Date(item.submittedAt).toLocaleString(locale)} · {item.fichierNom}
                        </Typography>
                      </Box>
                      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                        <Button
                          size="small"
                          startIcon={<DownloadIcon />}
                          onClick={() =>
                            void downloadWithAuth(`/justifications/${item.id}/file`, item.fichierNom).catch(
                              (err: Error) => setError(err.message),
                            )
                          }
                        >
                          {tr('Fichier')}
                        </Button>
                        {canDecide && (
                          <>
                            <Button
                              variant="contained"
                              color="success"
                              size="small"
                              startIcon={<CheckIcon />}
                              onClick={() => openDecision(item, 'accepte')}
                            >
                              {tr('Accepter')}
                            </Button>
                            <Button
                              variant="outlined"
                              color="error"
                              size="small"
                              startIcon={<CloseIcon />}
                              onClick={() => openDecision(item, 'refuse')}
                            >
                              {tr('Refuser')}
                            </Button>
                          </>
                        )}
                      </Stack>
                    </Stack>
                    <WorkflowTimeline
                      steps={[
                        { label: tr('Absence constatée'), status: 'done', timestamp: item.seanceDate },
                        { label: tr('Justificatif déposé'), status: 'done', timestamp: item.submittedAt },
                        { label: tr('Validation N1 & recalcul'), status: 'current' },
                      ]}
                    />
                  </Stack>
                </CardContent>
              </Card>
            ))}
            {pending.length === 0 && <Alert severity="success">{tr('Aucun justificatif en attente.')}</Alert>}
          </Stack>

          <Typography variant="h2" sx={{ mb: 2 }}>
            {tr('Traités')} ({processed.length})
          </Typography>
          <Stack spacing={1.5}>
            {processed.map((item) => (
              <Card key={item.id}>
                <CardContent>
                  <Stack spacing={2}>
                    <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} justifyContent="space-between">
                      <Box>
                        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                          <Typography variant="h3">{item.etudiantNom}</Typography>
                          <StatusChip value={item.statut} />
                        </Stack>
                        <Typography color="text.secondary">
                          {item.moduleIntitule} · {tr('séance du')} {formatLongDate(item.seanceDate, locale)}
                        </Typography>
                        {item.motif && (
                          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                            {tr('Motif')} : {item.motif}
                          </Typography>
                        )}
                      </Box>
                      <Button
                        size="small"
                        startIcon={<DownloadIcon />}
                        onClick={() =>
                          void downloadWithAuth(`/justifications/${item.id}/file`, item.fichierNom).catch(
                            (err: Error) => setError(err.message),
                          )
                        }
                      >
                        {tr('Fichier')}
                      </Button>
                    </Stack>
                    <WorkflowTimeline
                      steps={[
                        { label: tr('Absence constatée'), status: 'done', timestamp: item.seanceDate },
                        { label: tr('Justificatif déposé'), status: 'done', timestamp: item.submittedAt },
                        {
                          label: tr(item.statut === 'accepte' ? 'Accepté par N1' : 'Refusé par N1'),
                          status: item.statut === 'accepte' ? 'done' : 'error',
                          timestamp: item.decidedAt,
                          detail: item.motif,
                        },
                      ]}
                    />
                  </Stack>
                </CardContent>
              </Card>
            ))}
            {processed.length === 0 && <Alert severity="info">{tr('Aucun justificatif traité.')}</Alert>}
          </Stack>
        </>
      )}

      {tab === 1 && (
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' },
            gap: 2,
          }}
        >
          {catalog.modules.map((mod) => (
            <Card key={mod.id}>
              <CardContent>
                <Stack spacing={1.5}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Box>
                      <Typography variant="h3">
                        {mod.id} — {mod.intitule}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {mod.departement} · {mod.niveau}
                      </Typography>
                    </Box>
                    <Chip
                      label={`${tr('Actuel')} : ${mod.seuilAbsences} ${tr('absences')}${mod.absencesComptees ? '' : ` (${tr('non comptée')})`}`}
                      color="primary"
                      size="small"
                      variant="outlined"
                    />
                  </Stack>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <TextField
                      size="small"
                      type="number"
                      label={tr('Seuil (absences injustifiées)')}
                      value={thresholds[mod.id] ?? mod.seuilAbsences}
                      onChange={(e) =>
                        setThresholds((prev) => ({ ...prev, [mod.id]: Number(e.target.value) }))
                      }
                      inputProps={{ min: 1, max: 50 }}
                      disabled={!canDecide}
                      sx={{ width: 180 }}
                    />
                    {canDecide && (
                      <Button
                        variant="contained"
                        size="small"
                        startIcon={<TuneIcon />}
                        onClick={() => void saveThreshold(mod.id)}
                        disabled={savingThresholdId === mod.id}
                      >
                        {savingThresholdId === mod.id ? tr('Enregistrement…') : tr('Appliquer')}
                      </Button>
                    )}
                  </Stack>
                </Stack>
              </CardContent>
            </Card>
          ))}
        </Box>
      )}

      {tab === 2 && (
        <Stack spacing={2}>
          <Card className="no-print">
            <CardContent>
              <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ md: 'center' }}>
                <TextField
                  select
                  size="small"
                  label={tr('Groupe')}
                  value={reportGroupId}
                  onChange={(e) => setReportGroupId(e.target.value)}
                  sx={{ minWidth: 220 }}
                >
                  {catalog.groups.map((g) => (
                    <MenuItem key={g.id} value={g.id}>
                      {g.libelle}
                    </MenuItem>
                  ))}
                </TextField>
                <TextField
                  select
                  size="small"
                  label={tr('Module (optionnel)')}
                  value={reportModuleId}
                  onChange={(e) => setReportModuleId(e.target.value)}
                  sx={{ minWidth: 240 }}
                >
                  <MenuItem value="">{tr('Tous les modules')}</MenuItem>
                  {catalog.modules.map((m) => (
                    <MenuItem key={m.id} value={m.id}>
                      {m.id} — {m.intitule}
                    </MenuItem>
                  ))}
                </TextField>
                <Box sx={{ flex: 1 }} />
                <Button
                  variant="outlined"
                  startIcon={<DownloadIcon />}
                  disabled={!reportGroupId}
                  onClick={() => {
                    const qs = reportModuleId
                      ? `?moduleId=${encodeURIComponent(reportModuleId)}&format=csv`
                      : '?format=csv';
                    void downloadWithAuth(
                      `/groups/${reportGroupId}/attendance-report${qs}`,
                      `assiduite-${reportGroupId}.csv`,
                    ).catch((err: Error) => setError(err.message));
                  }}
                >
                  {tr('Export CSV')}
                </Button>
                <Button variant="outlined" startIcon={<PrintIcon />} onClick={() => window.print()}>
                  {tr('Imprimer PV')}
                </Button>
                {(role === 'N1' || role === 'N2') && (
                  <Button
                    variant="contained"
                    startIcon={<SendIcon />}
                    disabled={!reportGroupId}
                    onClick={() => void transmitGroupToProgres()}
                  >
                    {tr('Transmettre PROGRES')}
                  </Button>
                )}
              </Stack>
            </CardContent>
          </Card>

          {reportLoading ? (
            <Box sx={{ display: 'grid', placeItems: 'center', py: 6 }}>
              <CircularProgress />
            </Box>
          ) : report ? (
            <Card>
              <CardContent>
                <Typography variant="h3" gutterBottom>
                  {tr('PV d’assiduité')} — {report.groupLibelle} ({report.moduleIntitule})
                </Typography>
                {report.rows.length > 0 && (
                  <Box sx={{ mb: 3, mt: 1 }}>
                    <Typography variant="overline" color="text.secondary">
                      {tr('Absences injustifiées par étudiant')}
                    </Typography>
                    <Box sx={{ mt: 1 }}>
                      <HorizontalBarChart
                        data={report.rows.map((row) => ({
                          label: row.etudiantNom,
                          value: row.injustifiees,
                          marker: row.seuil,
                          color: row.alerte ? chartPalette.red : row.injustifiees === row.seuil ? chartPalette.amber : chartPalette.green,
                          hint: `${row.etudiantNom} : ${row.injustifiees} ${tr('absence(s) injustifiée(s)')} (${tr('seuil')} ${row.seuil})`,
                        }))}
                        unit=""
                        max={Math.max(6, ...report.rows.map((r) => r.seuil + 1))}
                      />
                    </Box>
                  </Box>
                )}
                <Box sx={{ overflowX: 'auto' }}>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>{tr('Étudiant')}</TableCell>
                        <TableCell align="right">{tr('Séances')}</TableCell>
                        <TableCell align="right">{tr('Présents')}</TableCell>
                        <TableCell align="right">{tr('Abs. Just.')}</TableCell>
                        <TableCell align="right">{tr('Abs. Injust.')}</TableCell>
                        <TableCell align="right">{tr('Taux injust.')}</TableCell>
                        <TableCell>{tr('Statut')}</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {report.rows.map((r) => (
                        <TableRow key={r.etudiantId}>
                          <TableCell>{r.etudiantNom}</TableCell>
                          <TableCell align="right">{r.seancesTenues}</TableCell>
                          <TableCell align="right">{r.presents}</TableCell>
                          <TableCell align="right">{r.justifiees}</TableCell>
                          <TableCell align="right">{r.injustifiees}</TableCell>
                          <TableCell align="right">{Math.round(r.tauxInjustifie * 100)} %</TableCell>
                          <TableCell>
                            <Chip
                              size="small"
                              label={tr(r.alerte ? 'Seuil dépassé' : 'Conforme')}
                              color={r.alerte ? 'error' : 'success'}
                              variant="outlined"
                            />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Box>
              </CardContent>
            </Card>
          ) : null}
        </Stack>
      )}

      {tab === 3 && (
        <Stack spacing={3}>
          <Box>
            <Typography variant="h2" sx={{ mb: 1.5 }}>
              {tr('Étudiants au-dessus du seuil')} ({candidates.length})
            </Typography>
            <Stack spacing={1.5}>
              {candidates.map((c) => (
                <Card key={`${c.etudiantId}_${c.moduleId}`}>
                  <CardContent>
                    <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={2}>
                      <Box>
                        <Typography variant="h3">{c.etudiantNom}</Typography>
                        <Typography variant="body2" color="text.secondary">
                          {c.moduleIntitule} ({c.groupeLibelle}) · {c.absencesInjustifiees} / {c.seancesTenues} {tr('séances')} (
                          {c.absencesInjustifiees} &gt; {tr('seuil')} {formatSeuil(c.seuil)})
                        </Typography>
                      </Box>
                      {role === 'N1' && (
                        <Button
                          variant="contained"
                          color="warning"
                          size="small"
                          startIcon={<GavelIcon />}
                          onClick={() => {
                            setProposeTarget(c);
                            setAvisN1('Seuil d’absentéisme injustifié dépassé sans régularisation.');
                          }}
                        >
                          {tr('Proposer l’exclusion (N1)')}
                        </Button>
                      )}
                    </Stack>
                  </CardContent>
                </Card>
              ))}
              {candidates.length === 0 && (
                <Alert severity="success">{tr('Aucun étudiant en dépassement non instruit.')}</Alert>
              )}
            </Stack>
          </Box>

          <Box>
            <Typography variant="h2" sx={{ mb: 1.5 }}>
              {tr('Dossiers d’exclusion W3')} ({cases.length})
            </Typography>
            <Stack spacing={2}>
              {cases.map((c) => (
                <Card key={c.id}>
                  <CardContent>
                    <Stack spacing={2}>
                      <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={2}>
                        <Box>
                          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                            <Typography variant="h3">{c.etudiantNom}</Typography>
                            <StatusChip
                              value={
                                c.statut === 'confirmee'
                                  ? 'refuse'
                                  : c.statut === 'rejetee'
                                    ? 'accepte'
                                    : 'en_attente'
                              }
                            />
                            {c.verificationCode && (
                              <Chip label={`${tr('Réf.')} ${c.verificationCode}`} size="small" variant="outlined" />
                            )}
                          </Stack>
                          <Typography color="text.secondary">
                            {c.moduleIntitule} · {Math.round(c.tauxInjustifie * 100)} % ({tr('seuil')} {formatSeuil(c.seuil)})
                          </Typography>
                          <Typography variant="body2" sx={{ mt: 0.5 }}>
                            {tr('Avis N1')} ({c.proposeePar}) : {c.avisN1}
                          </Typography>
                          {c.motifN2 && (
                            <Typography variant="body2" color="text.secondary">
                              {tr('Décision N2')} ({c.decidedBy}) : {c.motifN2}
                            </Typography>
                          )}
                        </Box>
                        <Stack direction="row" spacing={1} alignItems="center" className="no-print">
                          {c.verificationQrDataUrl && (
                            <Box
                              component="img"
                              src={c.verificationQrDataUrl}
                              alt={`QR ${c.verificationCode}`}
                              sx={{ width: 84, height: 84, borderRadius: 1, border: '1px solid', borderColor: 'divider' }}
                            />
                          )}
                          {role === 'N2' && c.statut === 'proposee' && (
                            <>
                              <Button
                                size="small"
                                variant="contained"
                                color="error"
                                onClick={() => {
                                  setDecideTarget(c);
                                  setExclDecision('confirmee');
                                  setMotifN2(tr('Exclusion confirmée après vérification du dossier.'));
                                }}
                              >
                                {tr('Confirmer (N2)')}
                              </Button>
                              <Button
                                size="small"
                                variant="outlined"
                                color="error"
                                onClick={() => {
                                  setDecideTarget(c);
                                  setExclDecision('rejetee');
                                  setMotifN2('');
                                }}
                              >
                                {tr('Rejeter')}
                              </Button>
                            </>
                          )}
                          {c.statut !== 'proposee' && (
                            <Button
                              size="small"
                              variant="outlined"
                              startIcon={<DownloadIcon />}
                              disabled={pdfGeneratingId === c.id}
                              onClick={() => void handleDownloadExclusionDecisionPdf(c)}
                            >
                              {tr(pdfGeneratingId === c.id ? 'Génération du PDF…' : 'Décision PDF')}
                            </Button>
                          )}
                          {c.statut === 'confirmee' && !c.progresTransmittedAt && (role === 'N1' || role === 'N2') && (
                            <Button
                              size="small"
                              variant="contained"
                              startIcon={<SendIcon />}
                              onClick={() => void transmitGroupToProgres(c.id)}
                            >
                              {tr('Transmettre PROGRES')}
                            </Button>
                          )}
                        </Stack>
                      </Stack>
                      <WorkflowTimeline
                        title={tr('Workflow W3 — Exclusion pour absentéisme')}
                        steps={[
                          {
                            label: tr('Seuil dépassé & alerte'),
                            status: 'done',
                            detail: `${Math.round(c.tauxInjustifie * 100)} % | ${tr('seuil')} ${formatSeuil(c.seuil)}`,
                          },
                          {
                            label: tr('Instruction & proposition N1'),
                            status: 'done',
                            timestamp: c.proposeeAt,
                          },
                          {
                            label: tr('Décision Doyen (N2)'),
                            status:
                              c.statut === 'confirmee'
                                ? 'done'
                                : c.statut === 'rejetee'
                                  ? 'error'
                                  : 'current',
                            timestamp: c.decidedAt,
                            detail: c.verificationCode,
                          },
                          {
                            label: tr('Transmission idempotente PROGRES'),
                            status: c.progresTransmittedAt
                              ? 'done'
                              : c.statut === 'confirmee'
                                ? 'current'
                                : 'upcoming',
                            timestamp: c.progresTransmittedAt,
                            detail: c.progresKey,
                          },
                        ]}
                      />
                    </Stack>
                  </CardContent>
                </Card>
              ))}
              {cases.length === 0 && (
                <Alert severity="info">{tr('Aucune procédure d’exclusion instruite pour le moment.')}</Alert>
              )}
            </Stack>
          </Box>
        </Stack>
      )}

      <Dialog open={Boolean(selected)} onClose={() => setSelected(null)} fullWidth maxWidth="sm">
        <DialogTitle>
          {tr(decision === 'accepte' ? 'Accepter le justificatif' : 'Refuser le justificatif')}
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <Alert severity="info">
              {selected?.etudiantNom} · {selected?.moduleIntitule}
            </Alert>
            <TextField
              label={tr('Motif / commentaire')}
              value={motif}
              onChange={(event) => setMotif(event.target.value)}
              multiline
              minRows={3}
              required={decision === 'refuse'}
              fullWidth
            />
            <DialogActions sx={{ px: 0 }}>
              <Button onClick={() => setSelected(null)} disabled={submitting}>
                {tr('Annuler')}
              </Button>
              <Button
                variant="contained"
                color={decision === 'accepte' ? 'success' : 'error'}
                onClick={() => void submitDecision()}
                disabled={submitting || (decision === 'refuse' && !motif.trim())}
              >
                {submitting ? tr('Enregistrement…') : tr('Confirmer')}
              </Button>
            </DialogActions>
          </Stack>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(proposeTarget)} onClose={() => setProposeTarget(null)} fullWidth maxWidth="sm">
        <DialogTitle>{tr('Instruire une exclusion (N1 → N2)')}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {proposeTarget && (
              <Alert severity="warning">
                {proposeTarget.etudiantNom} · {proposeTarget.moduleIntitule} ({Math.round(proposeTarget.tauxInjustifie * 100)} %)
              </Alert>
            )}
            <TextField
              label={tr('Avis motivé du chef de département')}
              value={avisN1}
              onChange={(e) => setAvisN1(e.target.value)}
              multiline
              minRows={3}
              required
              fullWidth
            />
            <DialogActions sx={{ px: 0 }}>
              <Button onClick={() => setProposeTarget(null)} disabled={submitting}>
                {tr('Annuler')}
              </Button>
              <Button
                variant="contained"
                color="warning"
                onClick={() => void submitExclusionProposal()}
                disabled={submitting || avisN1.trim().length < 3}
              >
                {tr('Transmettre à N2')}
              </Button>
            </DialogActions>
          </Stack>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(decideTarget)} onClose={() => setDecideTarget(null)} fullWidth maxWidth="sm">
        <DialogTitle>
          {tr(exclDecision === 'confirmee' ? 'Confirmer l’exclusion (N2)' : 'Rejeter l’exclusion (N2)')}
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {decideTarget && (
              <Alert severity="info">
                {decideTarget.etudiantNom} · {decideTarget.moduleIntitule}
              </Alert>
            )}
            <TextField
              label={tr('Motif officiel du Doyen')}
              value={motifN2}
              onChange={(e) => setMotifN2(e.target.value)}
              multiline
              minRows={3}
              required
              fullWidth
            />
            <DialogActions sx={{ px: 0 }}>
              <Button onClick={() => setDecideTarget(null)} disabled={submitting}>
                {tr('Annuler')}
              </Button>
              <Button
                variant="contained"
                color={exclDecision === 'confirmee' ? 'error' : 'primary'}
                onClick={() => void submitExclusionDecision()}
                disabled={submitting || motifN2.trim().length < 3}
              >
                {tr('Confirmer la décision')}
              </Button>
            </DialogActions>
          </Stack>
        </DialogContent>
      </Dialog>

      <ReviewQueueDialog
        open={reviewOpen}
        items={reviewItems}
        canDecide={canDecide}
        onClose={closeReview}
        onDecide={decideFromQueue}
        getContext={reviewContext}
      />

      <Snackbar
        open={Boolean(snackbar)}
        autoHideDuration={5000}
        onClose={() => setSnackbar(null)}
        message={snackbar || ''}
      />
    </>
  );
}
