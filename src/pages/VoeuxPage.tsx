import { useCallback, useEffect, useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import type {
  AffectationOverview,
  Module,
  SessionType,
  VoeuCampaignDept,
  VoeuChoix,
  VoeuTeacherStatus,
} from '../../shared/types';
import { apiFetch } from '../api';
import { useAuth } from '../auth/AuthProvider';
import { PageHeader } from '../components/PageHeader';
import { StatusChip } from '../components/StatusChip';
import { ResponsiveList } from '../components/ResponsiveList';
import { useRealtimeTableSync } from '../hooks/useRealtimeTableSync';
import { useI18n } from '../i18n';
import { buildChargeRecap } from '../utils/chargeRecap';
import { createOfficialPdf, drawTable, pdfText } from '../utils/pdf';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';

interface CampaignDetail {
  campagne: VoeuCampaignDept;
  modules: Module[];
  enseignants: VoeuTeacherStatus[];
  maFiche: VoeuChoix[];
  mesIndisponibles?: { jour: number; debut: string; fin: string }[];
}

const DAYS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi'];
type Slot = { jour: number; debut: string; fin: string };

type DraftChoix = Omit<VoeuChoix, 'id' | 'moduleIntitule'>;

function errorText(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

function typesOf(mod: Module | undefined): SessionType[] {
  if (!mod) return [];
  return (['CM', 'TD', 'TP'] as SessionType[]).filter((t) => (t === 'CM' ? mod.volumes.cm : t === 'TD' ? mod.volumes.td : mod.volumes.tp) > 0);
}

// ---------------------------------------------------------------------------
// Fiche de vœux enseignant (A2)
// ---------------------------------------------------------------------------

function FicheVoeux({ detail, onSaved }: { detail: CampaignDetail; onSaved: (message: string) => void }) {
  const { tr } = useI18n();
  const [choix, setChoix] = useState<DraftChoix[]>([]);
  const [indispo, setIndispo] = useState<Slot[]>([]);
  const [grid, setGrid] = useState<{ debut: string; fin: string }[]>([]);
  useEffect(() => {
    setIndispo(detail.mesIndisponibles || []);
  }, [detail.mesIndisponibles]);
  useEffect(() => {
    apiFetch<{ grilles: { normale: { creneaux: { debut: string; fin: string }[] } | null } }>('/settings/timetable-context')
      .then((ctx) => setGrid(ctx.grilles.normale?.creneaux || []))
      .catch(() => setGrid([]));
  }, []);
  const isIndispo = (jour: number, slot: { debut: string }) => indispo.some((u) => u.jour === jour && u.debut === slot.debut);
  const toggleIndispo = (jour: number, slot: { debut: string; fin: string }) =>
    setIndispo((cur) => (isIndispo(jour, slot) ? cur.filter((u) => !(u.jour === jour && u.debut === slot.debut)) : [...cur, { jour, ...slot }]));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const modById = useMemo(() => new Map(detail.modules.map((m) => [m.id, m])), [detail.modules]);
  const locked = detail.campagne.statut !== 'ouverte';

  useEffect(() => {
    setChoix(
      detail.maFiche
        .sort((a, b) => a.rang - b.rang)
        .map(({ moduleId, typeCours, rang, creneaux, contraintes }) => ({ moduleId, typeCours, rang, creneaux, contraintes })),
    );
  }, [detail.maFiche]);

  function addChoice() {
    const mod = detail.modules[0];
    setChoix([...choix, { moduleId: mod?.id || '', typeCours: typesOf(mod)[0] || 'TD', rang: choix.length + 1, creneaux: [], contraintes: '' }]);
  }

  async function submit() {
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/voeux-dept/${detail.campagne.id}/fiche`, {
        method: 'PUT',
        body: JSON.stringify({ choix: choix.map((c, index) => ({ ...c, rang: index + 1 })), indisponibles: indispo }),
      });
      onSaved('Fiche de vœux enregistrée.');
    } catch (err) {
      setError(errorText(err, 'Enregistrement impossible.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card variant="outlined">
      <CardContent>
        <Typography variant="h3" sx={{ mb: 0.5 }}>{tr('Ma fiche de vœux')}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {tr('Classez vos vœux par ordre de préférence : le premier est examiné en priorité lors de l’affectation.')}
          {detail.campagne.dateLimite ? ` ${tr('Date limite')} : ${detail.campagne.dateLimite}.` : ''}
        </Typography>
        {locked && <Alert severity="info" sx={{ mb: 2 }}>{tr('La campagne est clôturée : la fiche n’est plus modifiable.')}</Alert>}
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Stack spacing={1.5}>
          {choix.map((c, index) => {
            const mod = modById.get(c.moduleId);
            return (
              <Stack key={index} direction={{ xs: 'column', md: 'row' }} spacing={1} alignItems={{ md: 'center' }}>
                <Chip label={`${tr('Vœu')} ${index + 1}`} size="small" color={index === 0 ? 'primary' : 'default'} sx={{ minWidth: 72 }} />
                <TextField
                  select
                  size="small"
                  label={tr('Module')}
                  value={c.moduleId}
                  disabled={locked}
                  onChange={(e) => {
                    const next = modById.get(e.target.value);
                    setChoix(choix.map((x, i) => (i === index ? { ...x, moduleId: e.target.value, typeCours: typesOf(next).includes(x.typeCours) ? x.typeCours : typesOf(next)[0] } : x)));
                  }}
                  sx={{ minWidth: 260 }}
                >
                  {detail.modules.map((m) => (
                    <MenuItem key={m.id} value={m.id}>{m.intitule} ({m.niveau})</MenuItem>
                  ))}
                </TextField>
                <TextField
                  select
                  size="small"
                  label={tr('Type')}
                  value={c.typeCours}
                  disabled={locked}
                  onChange={(e) => setChoix(choix.map((x, i) => (i === index ? { ...x, typeCours: e.target.value as SessionType } : x)))}
                  sx={{ width: 100 }}
                >
                  {typesOf(mod).map((t) => (
                    <MenuItem key={t} value={t}>{t}</MenuItem>
                  ))}
                </TextField>
                <TextField
                  size="small"
                  label={tr('Contraintes (facultatif)')}
                  value={c.contraintes}
                  disabled={locked}
                  onChange={(e) => setChoix(choix.map((x, i) => (i === index ? { ...x, contraintes: e.target.value } : x)))}
                  sx={{ flex: 1 }}
                />
                {!locked && (
                  <IconButton color="error" aria-label={`${tr('Retirer le vœu')} ${index + 1}`} onClick={() => setChoix(choix.filter((_, i) => i !== index))}>
                    <DeleteOutlineIcon fontSize="small" />
                  </IconButton>
                )}
              </Stack>
            );
          })}
          {!choix.length && <Typography color="text.secondary">{tr('Aucun vœu pour l’instant.')}</Typography>}
        </Stack>
        {grid.length > 0 && (
          <Box sx={{ mt: 3 }}>
            <Typography sx={{ fontWeight: 600 }}>{tr('Créneaux où vous n’êtes pas disponible')}</Typography>
            <Typography color="text.secondary" sx={{ fontSize: '0.82rem', mb: 1 }}>
              {tr('Touchez un créneau pour le marquer. Le chef de département sera averti s’il vous y place.')}
            </Typography>
            <Box sx={{ overflowX: 'auto' }}>
              <Box sx={{ display: 'grid', gridTemplateColumns: `90px repeat(${grid.length}, minmax(64px, 1fr))`, gap: 0.5, minWidth: 90 + grid.length * 68 }}>
                <Box />
                {grid.map((slot) => (
                  <Typography key={slot.debut} sx={{ fontSize: '0.72rem', textAlign: 'center', color: 'text.secondary' }}>{slot.debut}</Typography>
                ))}
                {DAYS.map((day, jour) => (
                  <Box key={day} sx={{ display: 'contents' }}>
                    <Typography sx={{ fontSize: '0.82rem', alignSelf: 'center' }}>{tr(day)}</Typography>
                    {grid.map((slot) => {
                      const on = isIndispo(jour, slot);
                      return (
                        <Button
                          key={slot.debut}
                          size="small"
                          variant={on ? 'contained' : 'outlined'}
                          color={on ? 'error' : 'inherit'}
                          disabled={locked}
                          onClick={() => toggleIndispo(jour, slot)}
                          aria-pressed={on}
                          aria-label={`${tr(day)} ${slot.debut}–${slot.fin} : ${tr(on ? 'indisponible' : 'disponible')}`}
                          sx={{ minWidth: 0, minHeight: 36, fontSize: '0.7rem', borderColor: 'divider' }}
                        >
                          {on ? tr('Indispo') : ''}
                        </Button>
                      );
                    })}
                  </Box>
                ))}
              </Box>
            </Box>
          </Box>
        )}
        {!locked && (
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mt: 2 }} alignItems={{ sm: 'center' }}>
            <Button startIcon={<AddIcon />} onClick={addChoice} disabled={choix.length >= 20}>{tr('Ajouter un vœu')}</Button>
            <Button variant="contained" onClick={() => void submit()} disabled={saving || choix.length < 3}>{tr('Envoyer ma fiche')}</Button>
            {choix.length < 3 && (
              <Typography color="text.secondary" sx={{ fontSize: '0.82rem' }}>{tr('Au moins 3 choix classés sont nécessaires.')}</Typography>
            )}
          </Stack>
        )}
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Affectation (N1 édite, autres consultent)
// ---------------------------------------------------------------------------

function AffectationPanel({
  campagne,
  teachers,
  onChanged,
}: {
  campagne: VoeuCampaignDept;
  teachers: VoeuTeacherStatus[];
  onChanged: (message: string) => void;
}) {
  const { tr } = useI18n();
  const { role } = useAuth();
  const [overview, setOverview] = useState<AffectationOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  // V-06 : après validation, le chef peut encore ajuster ; chaque modification est tracée et notifiée.
  const editable = role === 'N1' && (campagne.affectationStatut === 'proposee' || campagne.affectationStatut === 'validee');
  const afterValidation = campagne.affectationStatut === 'validee';

  const load = useCallback(async () => {
    try {
      setOverview(await apiFetch<AffectationOverview>(`/voeux-dept/${campagne.id}/affectations`));
    } catch (err) {
      setError(errorText(err, 'Affectation indisponible.'));
    }
  }, [campagne.id]);

  useEffect(() => {
    void load();
  }, [load, campagne.affectationStatut]);
  useRealtimeTableSync(['affectations'], () => void load(), true, 600);

  async function assign(id: string, value: string) {
    setError(null);
    let body: Record<string, unknown>;
    if (value === '__vacataire__') {
      const nom = window.prompt(tr('Nom du vacataire :'));
      if (!nom) return;
      body = { vacataireNom: nom };
    } else {
      body = { enseignantId: value || null };
    }
    if (afterValidation) {
      const motif = window.prompt(tr('Affectation déjà validée : motif de la modification (communiqué aux enseignants) :'), '');
      if (motif === null) return;
      body.motif = motif;
    }
    try {
      await apiFetch(`/affectations/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
      await load();
    } catch (err) {
      setError(errorText(err, 'Affectation impossible.'));
    }
  }

  async function validate() {
    setError(null);
    try {
      await apiFetch(`/voeux-dept/${campagne.id}/validate`, { method: 'POST' });
      onChanged('Affectation validée : les enseignants et le doyen sont notifiés.');
    } catch (err) {
      setError(errorText(err, 'Validation impossible.'));
    }
  }

  // V-08 : tableau récapitulatif des charges par enseignant et par matière (mêmes totaux que l'écran).
  async function downloadChargesPdf() {
    if (!overview) return;
    try {
      const recap = buildChargeRecap(overview.affectations, overview.charges);
      const { pdf, y, margin, width } = await createOfficialPdf({
        code: 'V-08',
        title: 'Récapitulatif des charges d’enseignement',
        subtitle: `${campagne.departement} | ${campagne.semestre} | affectation ${campagne.affectationStatut === 'validee' ? 'validée' : 'proposée'}`,
        orientation: 'landscape',
      });
      const usable = width - margin * 2;
      let end = drawTable(pdf, {
        x: margin,
        y,
        widths: [usable * 0.3, usable * 0.14, usable * 0.14, usable * 0.14, usable * 0.14, usable * 0.14],
        header: ['Enseignant', 'Grade', 'h / semaine', 'Heures de base', 'Référence', 'Complémentaires'],
        rows: recap.map(({ charge: c }) => [
          c.enseignantNom,
          c.vacataire ? 'Vacataire' : c.grade || '-',
          String(c.heuresHebdo),
          String(c.heuresBase),
          c.vacataire ? '-' : String(c.chargeReference),
          c.surcharge ? `+${c.heuresComplementaires} h` : '-',
        ]),
      });
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9);
      const total = recap.reduce((sum, r) => sum + r.charge.heuresHebdo, 0);
      pdf.text(pdfText(`Total : ${Math.round(total * 100) / 100} h / semaine | unités non couvertes : ${overview.nonCouvertes}`), margin, end + 6);
      pdf.addPage();
      pdf.setFontSize(12);
      pdf.text(pdfText('Détail par enseignant et par matière'), margin, 16);
      end = drawTable(pdf, {
        x: margin,
        y: 22,
        widths: [usable * 0.25, usable * 0.3, usable * 0.08, usable * 0.25, usable * 0.12],
        header: ['Enseignant', 'Matière', 'Type', 'Sections / groupes', 'h / semaine'],
        rows: recap.flatMap((r) => [
          ...r.lignes.map((l, i) => [i === 0 ? r.charge.enseignantNom : '', l.moduleIntitule, l.type, l.cibles.join(', '), String(l.heuresHebdo)]),
          ['', `Total ${r.charge.enseignantNom}`, '', '', String(r.totalLignes)],
        ]),
      });
      pdf.save(`V-08_charges_${campagne.semestre}.pdf`);
    } catch (err) {
      setError(errorText(err, 'Téléchargement impossible.'));
    }
  }

  if (!overview) return error ? <Alert severity="error">{error}</Alert> : <CircularProgress />;
  if (!overview.affectations.length) return null;

  return (
    <Stack spacing={2}>
      {error && <Alert severity="error">{error}</Alert>}
      <Card variant="outlined">
        <CardContent>
          <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" spacing={1} sx={{ mb: 2 }}>
            <Box>
              <Typography variant="h3">{tr('Charges des enseignants')}</Typography>
              <Typography variant="body2" color="text.secondary">
                {tr('Heures de base = heures × pondération du type. Au-delà de la charge de référence : heures complémentaires.')}
              </Typography>
            </Box>
            <Stack direction="row" spacing={1} alignItems="center">
              <Button variant="outlined" size="small" startIcon={<PictureAsPdfIcon />} onClick={() => void downloadChargesPdf()}>
                {tr('Récapitulatif PDF')}
              </Button>
              <StatusChip value={campagne.affectationStatut} />
            </Stack>
          </Stack>
          <ResponsiveList
            rows={overview.charges}
            getKey={(c) => c.enseignantId}
            columns={[
              { key: 'nom', label: tr('Enseignant'), primary: true, render: (c) => c.enseignantNom },
              { key: 'grade', label: tr('Grade'), render: (c) => (c.vacataire ? <Chip size="small" label={tr('Vacataire')} /> : c.grade || '—') },
              { key: 'h', label: tr('h / semaine'), align: 'right', render: (c) => c.heuresHebdo },
              { key: 'hb', label: tr('Heures de base'), align: 'right', render: (c) => c.heuresBase },
              { key: 'ref', label: tr('Référence'), align: 'right', render: (c) => (c.vacataire ? '—' : c.chargeReference) },
              { key: 'hc', label: tr('Complémentaires'), align: 'right', render: (c) => (c.surcharge ? <Chip size="small" color="warning" label={`+${c.heuresComplementaires} h`} /> : '—') },
            ]}
          />
        </CardContent>
      </Card>
      <Card variant="outlined">
        <CardContent>
          <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={1} sx={{ mb: 2 }}>
            <Box>
              <Typography variant="h3">{tr('Affectation des enseignements')}</Typography>
              <Typography variant="body2" color="text.secondary">
                {overview.nonCouvertes > 0
                  ? `${overview.nonCouvertes} ${tr('unité(s) sans enseignant : affectez un enseignant ou un vacataire.')}`
                  : tr('Toutes les unités sont couvertes.')}
              </Typography>
            </Box>
            {editable && !afterValidation && (
              <Button variant="contained" onClick={() => void validate()} disabled={overview.nonCouvertes > 0}>
                {tr('Valider l’affectation')}
              </Button>
            )}
          </Stack>
          <ResponsiveList
            rows={overview.affectations}
            getKey={(a) => a.id}
            columns={[
              { key: 'mod', label: tr('Module'), primary: true, render: (a) => `${a.moduleIntitule} — ${a.type}` },
              { key: 'cible', label: tr('Section / groupe'), render: (a) => a.cibleLibelle },
              { key: 'h', label: tr('h / semaine'), align: 'right', render: (a) => a.heuresHebdo },
              {
                key: 'ens',
                label: tr('Enseignant'),
                render: (a) =>
                  editable ? (
                    <TextField
                      select
                      size="small"
                      fullWidth
                      value={a.vacataire ? '__current_vac__' : a.enseignantId || ''}
                      onChange={(e) => void assign(a.id, e.target.value)}
                      inputProps={{ 'aria-label': `${tr('Enseignant')} — ${a.moduleIntitule} ${a.type} ${a.cibleLibelle}` }}
                      sx={{ minWidth: 200 }}
                    >
                      <MenuItem value="">
                        <em>{tr('Non couvert')}</em>
                      </MenuItem>
                      {a.vacataire && <MenuItem value="__current_vac__">{a.enseignantNom} ({tr('vacataire')})</MenuItem>}
                      {teachers.map((t) => (
                        <MenuItem key={t.enseignantId} value={t.enseignantId}>{t.enseignantNom}</MenuItem>
                      ))}
                      <MenuItem value="__vacataire__">{tr('Recruter un vacataire…')}</MenuItem>
                    </TextField>
                  ) : (
                    a.enseignantNom || <Typography color="warning.main" sx={{ fontSize: '0.875rem' }}>{tr('Non couvert')}</Typography>
                  ),
              },
              {
                key: 'orig',
                label: tr('Origine'),
                render: (a) => (a.origine === 'voeu' ? `${tr('Vœu')} ${a.rangVoeu ?? ''}` : a.origine === 'vacataire' ? tr('Vacataire') : tr('Manuel')),
              },
            ]}
          />
        </CardContent>
      </Card>
    </Stack>
  );
}

// ---------------------------------------------------------------------------

export function VoeuxPage() {
  const { role } = useAuth();
  const { tr } = useI18n();
  const [campaigns, setCampaigns] = useState<VoeuCampaignDept[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [detail, setDetail] = useState<CampaignDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ titre: 'Fiches de vœux — semestre 2', semestre: '2026-S2', dateOuverture: new Date().toISOString().slice(0, 10), dateLimite: '' });

  const loadCampaigns = useCallback(async () => {
    try {
      const list = await apiFetch<VoeuCampaignDept[]>('/voeux-dept');
      setCampaigns(list);
      setSelectedId((current) => current || list[0]?.id || '');
    } catch (err) {
      setError(errorText(err, 'Campagnes indisponibles.'));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadDetail = useCallback(async () => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    try {
      setDetail(await apiFetch<CampaignDetail>(`/voeux-dept/${selectedId}`));
    } catch (err) {
      setError(errorText(err, 'Campagne indisponible.'));
    }
  }, [selectedId]);

  useEffect(() => {
    void loadCampaigns();
  }, [loadCampaigns]);
  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);
  // Temps réel : fiches reçues, clôture, proposition et validation apparaissent sans recharger.
  useRealtimeTableSync(['campagnes_voeux', 'voeux', 'affectations'], () => {
    void loadCampaigns();
    void loadDetail();
  }, true, 600);

  const refresh = async (message?: string) => {
    if (message) setNotice(tr(message));
    await loadCampaigns();
    await loadDetail();
  };

  async function action(path: string, success: (data: Record<string, unknown>) => string) {
    setError(null);
    try {
      const data = await apiFetch<Record<string, unknown>>(path, { method: 'POST' });
      await refresh(success(data));
    } catch (err) {
      setError(errorText(err, 'Action impossible.'));
    }
  }

  async function createCampaign() {
    setError(null);
    try {
      const created = await apiFetch<VoeuCampaignDept>('/voeux-dept', {
        method: 'POST',
        body: JSON.stringify({ ...form, dateOuverture: form.dateOuverture || null, dateLimite: form.dateLimite || null }),
      });
      setSelectedId(created.id);
      await refresh('Campagne ouverte : les enseignants du département sont notifiés.');
    } catch (err) {
      setError(errorText(err, 'Ouverture impossible.'));
    }
  }

  const campagne = detail?.campagne;
  const submitted = detail?.enseignants.filter((t) => t.soumis).length || 0;

  return (
    <>
      <PageHeader
        title="Vœux & affectation"
        subtitle={
          role === 'A2'
            ? 'Remplissez votre fiche de vœux et consultez votre charge une fois l’affectation validée.'
            : 'Campagne de vœux, relance, clôture, proposition d’affectation, vacataires, heures complémentaires et validation.'
        }
        actions={
          campaigns.length > 0 ? (
            <TextField select size="small" label={tr('Campagne')} value={selectedId} onChange={(e) => setSelectedId(e.target.value)} sx={{ minWidth: 260 }}>
              {campaigns.map((c) => (
                <MenuItem key={c.id} value={c.id}>{c.titre} · {c.departement}</MenuItem>
              ))}
            </TextField>
          ) : undefined
        }
      />
      {notice && <Alert severity="success" onClose={() => setNotice(null)} sx={{ mb: 2 }}>{notice}</Alert>}
      {error && <Alert severity="error" onClose={() => setError(null)} sx={{ mb: 2 }}>{error}</Alert>}
      {loading && <CircularProgress />}

      {role === 'N1' && !campaigns.some((c) => c.statut === 'ouverte') && !loading && (
        <Card variant="outlined" sx={{ mb: 2 }}>
          <CardContent>
            <Typography variant="h3" sx={{ mb: 1.5 }}>{tr('Ouvrir une campagne de vœux')}</Typography>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5}>
              <TextField size="small" label={tr('Titre')} value={form.titre} onChange={(e) => setForm({ ...form, titre: e.target.value })} sx={{ minWidth: 280 }} />
              <TextField size="small" label={tr('Semestre')} value={form.semestre} onChange={(e) => setForm({ ...form, semestre: e.target.value })} />
              <TextField size="small" type="date" label={tr('Ouverture')} InputLabelProps={{ shrink: true }} value={form.dateOuverture} onChange={(e) => setForm({ ...form, dateOuverture: e.target.value })} />
              <TextField size="small" type="date" label={tr('Clôture')} InputLabelProps={{ shrink: true }} value={form.dateLimite} onChange={(e) => setForm({ ...form, dateLimite: e.target.value })} />
              <Button variant="contained" onClick={() => void createCampaign()}>{tr('Ouvrir et notifier')}</Button>
            </Stack>
          </CardContent>
        </Card>
      )}

      {!loading && !campaigns.length && role !== 'N1' && <Alert severity="info">{tr('Aucune campagne de vœux pour le moment.')}</Alert>}

      {campagne && detail && (
        <Stack spacing={2}>
          <Card variant="outlined">
            <CardContent>
              <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={2}>
                <Box>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Typography variant="h2">{campagne.titre}</Typography>
                    <StatusChip value={campagne.statut} />
                  </Stack>
                  <Typography color="text.secondary" sx={{ mt: 0.5, fontSize: '0.9rem' }}>
                    {campagne.departement} — {campagne.semestre}
                    {campagne.dateLimite ? ` — ${tr('date limite')} ${campagne.dateLimite}` : ''}
                    {campagne.relanceAt ? ` — ${tr('relancée le')} ${new Date(campagne.relanceAt).toLocaleDateString()}` : ''}
                  </Typography>
                </Box>
                {role === 'N1' && (
                  <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="flex-start">
                    {campagne.statut === 'ouverte' && (
                      <>
                        <Button variant="outlined" onClick={() => void action(`/voeux-dept/${campagne.id}/relance`, (d) => `${d.relances} ${tr('enseignant(s) relancé(s).')}`)}>
                          {tr('Relancer les retardataires')}
                        </Button>
                        <Button variant="outlined" color="warning" onClick={() => void action(`/voeux-dept/${campagne.id}/close`, () => 'Campagne clôturée.')}>
                          {tr('Clôturer')}
                        </Button>
                      </>
                    )}
                    {campagne.statut === 'closee' && campagne.affectationStatut !== 'validee' && (
                      <Button variant="contained" onClick={() => void action(`/voeux-dept/${campagne.id}/proposition`, () => 'Proposition d’affectation calculée à partir des vœux.')}>
                        {tr(campagne.affectationStatut === 'proposee' ? 'Recalculer la proposition' : 'Proposer l’affectation')}
                      </Button>
                    )}
                  </Stack>
                )}
              </Stack>
              {role !== 'A2' && detail.enseignants.length > 0 && (
                <Box sx={{ mt: 2 }}>
                  <Typography sx={{ fontWeight: 600, mb: 1 }}>
                    {submitted} / {detail.enseignants.length} {tr('fiches reçues')}
                  </Typography>
                  <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                    {detail.enseignants.map((t) => (
                      <Chip
                        key={t.enseignantId}
                        size="small"
                        variant={t.soumis ? 'filled' : 'outlined'}
                        color={t.soumis ? 'success' : 'default'}
                        label={`${t.enseignantNom}${t.soumis ? ` · ${t.choix} ${tr('vœu(x)')}` : ` · ${tr('en attente')}`}`}
                      />
                    ))}
                  </Stack>
                </Box>
              )}
            </CardContent>
          </Card>

          {role === 'A2' && <FicheVoeux detail={detail} onSaved={(m) => void refresh(m)} />}

          {campagne.affectationStatut !== 'aucune' && (role !== 'A2' || campagne.affectationStatut === 'validee') && (
            <AffectationPanel campagne={campagne} teachers={detail.enseignants} onChanged={(m) => void refresh(m)} />
          )}
        </Stack>
      )}
    </>
  );
}
