import { useCallback, useEffect, useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import FormControlLabel from '@mui/material/FormControlLabel';
import ListItemText from '@mui/material/ListItemText';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import type { Emd, EmdConflict, GrilleHoraire, Group, Module, Room, UserProfile } from '../../shared/types';
import { buildSectionsCatalog } from '../../shared/timetable';
import { apiFetch, ApiError } from '../api';
import { useAuth } from '../auth/AuthProvider';
import { SEMESTER } from '../constants';
import { PageHeader } from '../components/PageHeader';
import { StatusChip } from '../components/StatusChip';
import { LiveBadge } from '../components/LiveBadge';
import { ResponsiveList } from '../components/ResponsiveList';
import { useRealtimeTableSync } from '../hooks/useRealtimeTableSync';
import { useI18n } from '../i18n';
import { TeacherRemindersDialog } from '../components/TeacherRemindersDialog';
import SendIcon from '@mui/icons-material/Send';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import { createOfficialPdf, drawTable, pdfText } from '../utils/pdf';

interface Catalog {
  modules: Module[];
  groups: Group[];
  teachers: UserProfile[];
  rooms: Room[];
}

interface TimetableContext {
  grilles: { normale: GrilleHoraire | null };
  sallesAttribuees: string[] | null;
}

const CONFLICT_LABELS: Record<EmdConflict['type'], string> = {
  surveillant: 'Surveillant',
  salle: 'Salle',
  section: 'Section',
  capacite: 'Capacité',
  calendrier: 'Calendrier',
};

export function EmdPage() {
  const { role, delegation } = useAuth();
  const { tr, lang } = useI18n();
  const locale = lang === 'ar' ? 'ar-DZ' : lang === 'en' ? 'en-US' : 'fr-FR';
  const [emds, setEmds] = useState<Emd[]>([]);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [context, setContext] = useState<TimetableContext | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<EmdConflict[]>([]);
  const [saving, setSaving] = useState(false);
  const [view, setView] = useState<'calendrier' | 'liste'>('calendrier');
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const isN1 = role === 'N1';
  const canRemind = isN1 && !delegation;
  const [remindOpen, setRemindOpen] = useState(false);
  const [publishedMessage, setPublishedMessage] = useState<string | null>(null);

  const [form, setForm] = useState({
    moduleId: '',
    sectionKey: '',
    jour: '',
    debut: '08:30',
    fin: '10:00',
    salles: [] as string[],
    surveillants: [] as string[],
    autoSurveillants: true,
  });

  const load = useCallback(async () => {
    try {
      setEmds(await apiFetch<Emd[]>(`/emds?semestre=${encodeURIComponent(SEMESTER)}`));
      setUpdatedAt(new Date());
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Planning indisponible.'));
    }
  }, [tr]);

  useEffect(() => {
    void load();
    if (isN1) {
      apiFetch<Catalog>('/catalog').then(setCatalog).catch(() => setCatalog(null));
      apiFetch<TimetableContext>('/settings/timetable-context').then(setContext).catch(() => setContext(null));
    }
  }, [load, isN1]);

  useRealtimeTableSync(['emds'], () => void load());

  const sections = useMemo(() => buildSectionsCatalog(catalog?.groups || []), [catalog?.groups]);
  const selectedModule = catalog?.modules.find((m) => m.id === form.moduleId);
  const moduleSections = sections.filter(
    (s) => !selectedModule || (s.niveau === selectedModule.niveau && s.specialite === selectedModule.specialite),
  );
  const rooms = (catalog?.rooms || []).filter(
    (r) => r.statut !== 'maintenance' && (!context?.sallesAttribuees || context.sallesAttribuees.includes(r.code)),
  );
  const effectif = moduleSections.find((s) => s.key === form.sectionKey)?.groups.reduce((n, g) => n + g.etudiants.length, 0) || 0;
  const capacite = rooms.filter((r) => form.salles.includes(r.code)).reduce((n, r) => n + r.capacite, 0);
  const gridSlots = context?.grilles.normale?.creneaux || [];

  async function submit() {
    setSaving(true);
    setError(null);
    setConflicts([]);
    try {
      await apiFetch<Emd>('/emds', {
        method: 'POST',
        body: JSON.stringify({
          moduleId: form.moduleId,
          sectionKey: form.sectionKey,
          jour: form.jour,
          creneau: { debut: form.debut, fin: form.fin },
          salles: form.salles,
          surveillants: form.surveillants,
          autoSurveillants: form.autoSurveillants,
          semestre: SEMESTER,
        }),
      });
      setNotice(tr('EMD ajouté au planning (brouillon).'));
      await load();
    } catch (err) {
      const details = err instanceof ApiError ? (err.details as { conflicts?: EmdConflict[] } | undefined) : undefined;
      if (details?.conflicts?.length) setConflicts(details.conflicts);
      setError(err instanceof Error ? err.message : tr('Création impossible.'));
    } finally {
      setSaving(false);
    }
  }

  // E-12 : listes d'émargement par salle (une page par salle, étudiants répartis par ordre alphabétique).
  async function downloadEmargement(emd: Emd) {
    try {
      const data = await apiFetch<{ emd: Emd; salles: { salle: string; capacite: number; etudiants: { id: string; nom: string; groupe: string }[] }[] }>(
        `/emds/${emd.id}/emargement`,
      );
      let doc: Awaited<ReturnType<typeof createOfficialPdf>> | null = null;
      for (const [index, room] of data.salles.entries()) {
        const subtitle = `${emd.jour} | ${emd.creneau.debut}-${emd.creneau.fin} | ${emd.sectionLabel} | salle ${room.salle} (${room.etudiants.length} / ${room.capacite} places)`;
        if (!doc) {
          doc = await createOfficialPdf({ code: 'E-12', title: `Liste d’émargement — ${emd.moduleIntitule}`, subtitle });
        } else {
          doc.pdf.addPage();
          doc.pdf.setFont('helvetica', 'bold');
          doc.pdf.setFontSize(13);
          doc.pdf.text(pdfText(`Liste d’émargement — ${emd.moduleIntitule}`), doc.margin, 18);
          doc.pdf.setFont('helvetica', 'normal');
          doc.pdf.setFontSize(9.5);
          doc.pdf.text(pdfText(subtitle), doc.margin, 24);
        }
        const { pdf, margin, width } = doc;
        const usable = width - margin * 2;
        const end = drawTable(pdf, {
          x: margin,
          y: index === 0 ? doc.y : 30,
          widths: [10, usable - 10 - 30 - 25 - 40, 30, 25, 40],
          header: ['N°', 'Étudiant', 'Groupe', 'N° copie', 'Signature'],
          rows: room.etudiants.map((st, i) => [String(i + 1), st.nom, st.groupe, '', '']),
          fontSize: 9,
        });
        pdf.setFontSize(9);
        pdf.text(pdfText(`Surveillants : ${emd.surveillantsNoms.join(', ') || '-'}`), margin, Math.min(end + 10, pdf.internal.pageSize.getHeight() - 20));
        pdf.text(pdfText('Présents : ______   Absents : ______   Signatures des surveillants :'), margin, Math.min(end + 18, pdf.internal.pageSize.getHeight() - 12));
      }
      doc?.pdf.save(`E-12_emargement_${emd.moduleIntitule.replace(/\s+/g, '_')}_${emd.jour}.pdf`);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Téléchargement impossible.'));
    }
  }

  async function publish() {
    setError(null);
    setConflicts([]);
    try {
      const result = await apiFetch<{ published: number; notified: number }>('/emds/publish', {
        method: 'POST',
        body: JSON.stringify({ semestre: SEMESTER }),
      });
      const message = `${result.published} ${tr('EMD publié(s)')} — ${result.notified} ${tr('étudiants et surveillants notifiés.')}`;
      setNotice(message);
      await load();
      if (canRemind) {
        setPublishedMessage(message);
        setRemindOpen(true);
      }
    } catch (err) {
      const details = err instanceof ApiError ? (err.details as { conflicts?: EmdConflict[] } | undefined) : undefined;
      if (details?.conflicts?.length) setConflicts(details.conflicts);
      setError(err instanceof Error ? err.message : tr('Publication impossible.'));
    }
  }

  async function remove(emd: Emd) {
    try {
      if (emd.statut === 'brouillon') await apiFetch(`/emds/${emd.id}`, { method: 'DELETE' });
      else {
        const motif = window.prompt(tr('Motif de l’annulation (communiqué aux étudiants) :'), '');
        if (motif === null) return;
        await apiFetch(`/emds/${emd.id}/cancel`, { method: 'POST', body: JSON.stringify({ motif }) });
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Action impossible.'));
    }
  }

  const drafts = emds.filter((e) => e.statut === 'brouillon').length;
  const byDay = useMemo(() => {
    const map = new Map<string, Emd[]>();
    for (const e of emds) map.set(e.jour, [...(map.get(e.jour) || []), e]);
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [emds]);
  const fmt = (iso: string) =>
    new Date(`${iso}T12:00:00`).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <>
      <PageHeader
        title="Examens (EMD)"
        subtitle={
          isN1
            ? 'Programmation des EMD par section : contrôle des surveillants, des salles, de la section et de la capacité, puis publication.'
            : role === 'A2'
              ? 'Vos surveillances d’examens publiées.'
              : 'Planning des examens publié.'
        }
        actions={
          isN1 ? (
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              {canRemind && (
                <Button
                  variant="contained"
                  color="success"
                  startIcon={<SendIcon />}
                  onClick={() => {
                    setPublishedMessage(null);
                    setRemindOpen(true);
                  }}
                >
                  {tr('Envoyer aux surveillants')}
                </Button>
              )}
              {drafts > 0 && (
                <Button variant="contained" onClick={() => void publish()}>
                  {tr('Publier')} {drafts} {tr('EMD')}
                </Button>
              )}
            </Stack>
          ) : undefined
        }
      />
      {canRemind && (
        <TeacherRemindersDialog
          open={remindOpen}
          kind="emd"
          publishedMessage={publishedMessage}
          onClose={() => setRemindOpen(false)}
          onSent={(message) => setNotice(message)}
        />
      )}
      {notice && <Alert severity="success" onClose={() => setNotice(null)} sx={{ mb: 2 }}>{notice}</Alert>}
      {error && (
        <Alert severity="error" onClose={() => setError(null)} sx={{ mb: 2 }}>
          {error}
          {conflicts.length > 0 && (
            <Box component="ul" sx={{ m: 0, mt: 1, pl: 2.5 }}>
              {conflicts.map((c, i) => (
                <li key={i}>
                  <strong>{tr(CONFLICT_LABELS[c.type])}</strong> — {c.message}
                </li>
              ))}
            </Box>
          )}
        </Alert>
      )}

      {isN1 && catalog && (
        <Card variant="outlined" sx={{ mb: 2 }}>
          <CardContent>
            <Typography variant="h3" sx={{ mb: 2 }}>{tr('Programmer un EMD')}</Typography>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' }, gap: 2 }}>
              <TextField select size="small" label={tr('Module')} value={form.moduleId} onChange={(e) => setForm({ ...form, moduleId: e.target.value, sectionKey: '' })}>
                {catalog.modules.map((m) => (
                  <MenuItem key={m.id} value={m.id}>{m.intitule} ({m.niveau})</MenuItem>
                ))}
              </TextField>
              <TextField select size="small" label={tr('Section')} value={form.sectionKey} onChange={(e) => setForm({ ...form, sectionKey: e.target.value })} disabled={!form.moduleId}>
                {moduleSections.map((s) => (
                  <MenuItem key={s.key} value={s.key}>{s.label}</MenuItem>
                ))}
              </TextField>
              <TextField size="small" type="date" label={tr('Date')} InputLabelProps={{ shrink: true }} value={form.jour} onChange={(e) => setForm({ ...form, jour: e.target.value })} />
              {gridSlots.length > 0 ? (
                <TextField
                  select
                  size="small"
                  label={tr('Créneau')}
                  value={`${form.debut}-${form.fin}`}
                  onChange={(e) => {
                    const [debut, fin] = e.target.value.split('-');
                    setForm({ ...form, debut, fin });
                  }}
                >
                  {gridSlots.map((s) => (
                    <MenuItem key={s.debut} value={`${s.debut}-${s.fin}`}>{s.debut}–{s.fin}</MenuItem>
                  ))}
                </TextField>
              ) : (
                <Stack direction="row" spacing={1}>
                  <TextField size="small" type="time" label={tr('Début')} InputLabelProps={{ shrink: true }} value={form.debut} onChange={(e) => setForm({ ...form, debut: e.target.value })} />
                  <TextField size="small" type="time" label={tr('Fin')} InputLabelProps={{ shrink: true }} value={form.fin} onChange={(e) => setForm({ ...form, fin: e.target.value })} />
                </Stack>
              )}
              <TextField
                select
                size="small"
                label={tr('Salles')}
                value={form.salles}
                SelectProps={{ multiple: true, renderValue: (v) => (v as string[]).join(', ') }}
                onChange={(e) => setForm({ ...form, salles: typeof e.target.value === 'string' ? e.target.value.split(',') : (e.target.value as string[]) })}
                helperText={form.sectionKey ? `${capacite} ${tr('places pour')} ${effectif} ${tr('étudiants')}` : undefined}
                error={Boolean(form.sectionKey && form.salles.length && capacite < effectif)}
              >
                {rooms.map((r) => (
                  <MenuItem key={r.code} value={r.code}>
                    <Checkbox size="small" checked={form.salles.includes(r.code)} />
                    <ListItemText primary={`${r.code} · ${r.capacite} ${tr('places')}`} />
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                select
                size="small"
                label={tr('Surveillants')}
                value={form.surveillants}
                SelectProps={{
                  multiple: true,
                  renderValue: (v) => (v as string[]).map((id) => catalog.teachers.find((t) => t.id === id)?.nom || id).join(', '),
                }}
                onChange={(e) => setForm({ ...form, surveillants: typeof e.target.value === 'string' ? e.target.value.split(',') : (e.target.value as string[]) })}
                helperText={form.autoSurveillants ? tr('Complété automatiquement par des enseignants libres.') : undefined}
              >
                {catalog.teachers.map((t) => (
                  <MenuItem key={t.id} value={t.id}>
                    <Checkbox size="small" checked={form.surveillants.includes(t.id)} />
                    <ListItemText primary={t.nom} />
                  </MenuItem>
                ))}
              </TextField>
            </Box>
            <Stack direction="row" spacing={2} alignItems="center" sx={{ mt: 2 }} flexWrap="wrap" useFlexGap>
              <FormControlLabel
                control={<Checkbox checked={form.autoSurveillants} onChange={(e) => setForm({ ...form, autoSurveillants: e.target.checked })} />}
                label={tr('Désigner automatiquement les surveillants manquants')}
              />
              <Button
                variant="contained"
                disabled={saving || !form.moduleId || !form.sectionKey || !form.jour || !form.salles.length}
                onClick={() => void submit()}
              >
                {tr('Vérifier et ajouter')}
              </Button>
            </Stack>
          </CardContent>
        </Card>
      )}

      <Card variant="outlined">
        <CardContent>
          <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={1.5} sx={{ mb: 2 }}>
            <Box>
              <Typography variant="h3">{tr('Planning des EMD')}</Typography>
              <LiveBadge updatedAt={updatedAt} />
            </Box>
            <ToggleButtonGroup exclusive size="small" value={view} onChange={(_, v: 'calendrier' | 'liste' | null) => v && setView(v)} aria-label={tr('Affichage')}>
              <ToggleButton value="calendrier">{tr('Calendrier')}</ToggleButton>
              <ToggleButton value="liste">{tr('Liste')}</ToggleButton>
            </ToggleButtonGroup>
          </Stack>
          {!emds.length ? (
            <Typography color="text.secondary">{tr('Aucun EMD programmé.')}</Typography>
          ) : view === 'calendrier' ? (
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', lg: 'repeat(auto-fill, minmax(230px, 1fr))' }, gap: 1.5 }}>
              {byDay.map(([jour, list]) => (
                <Box key={jour} sx={{ border: 1, borderColor: 'divider', borderRadius: 1, overflow: 'hidden' }}>
                  <Box sx={{ px: 1.5, py: 1, bgcolor: 'action.hover', borderBottom: 1, borderColor: 'divider' }}>
                    <Typography sx={{ fontWeight: 600, textTransform: 'capitalize' }}>{fmt(jour)}</Typography>
                    <Typography color="text.secondary" sx={{ fontSize: '0.78rem' }}>{list.length} {tr('épreuve(s)')}</Typography>
                  </Box>
                  <Stack spacing={1} sx={{ p: 1.25 }}>
                    {list.map((emd) => (
                      <Box
                        key={emd.id}
                        sx={{
                          borderInlineStart: '4px solid',
                          borderColor: emd.statut === 'publiee' ? 'success.main' : emd.statut === 'annulee' ? 'error.main' : 'warning.main',
                          pl: 1.25,
                          py: 0.5,
                          opacity: emd.statut === 'annulee' ? 0.6 : 1,
                        }}
                      >
                        <Typography sx={{ fontSize: '0.8rem', color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>
                          {emd.creneau.debut}–{emd.creneau.fin} · {emd.salles.join(', ')}
                        </Typography>
                        <Typography sx={{ fontWeight: 600, fontSize: '0.9rem', textDecoration: emd.statut === 'annulee' ? 'line-through' : 'none' }}>
                          {emd.moduleIntitule}
                        </Typography>
                        <Typography sx={{ fontSize: '0.8rem' }}>{emd.sectionLabel}</Typography>
                        {emd.statut !== 'publiee' && <StatusChip value={emd.statut} />}
                      </Box>
                    ))}
                  </Stack>
                </Box>
              ))}
            </Box>
          ) : (
            <ResponsiveList
              rows={emds}
              getKey={(e) => e.id}
              actions={(emd) =>
                emd.statut !== 'annulee' ? (
                  <Stack direction="row" spacing={0.5}>
                    {['N1', 'N2', 'N3', 'A2'].includes(role || '') && (
                      <Button size="small" startIcon={<PictureAsPdfIcon />} onClick={() => void downloadEmargement(emd)}>
                        {tr('Émargement')}
                      </Button>
                    )}
                    {isN1 && (
                      <Button size="small" color="error" onClick={() => void remove(emd)}>
                        {tr(emd.statut === 'brouillon' ? 'Supprimer' : 'Annuler')}
                      </Button>
                    )}
                  </Stack>
                ) : null
              }
              columns={[
                { key: 'module', label: tr('Module'), primary: true, render: (e) => e.moduleIntitule },
                { key: 'date', label: tr('Date'), render: (e) => <span style={{ whiteSpace: 'nowrap' }}>{fmt(e.jour)}</span> },
                { key: 'horaire', label: tr('Horaire'), render: (e) => `${e.creneau.debut}–${e.creneau.fin}` },
                { key: 'section', label: tr('Section'), render: (e) => e.sectionLabel },
                { key: 'salles', label: tr('Salles'), render: (e) => `${e.salles.join(', ')} (${e.capacite} ${tr('places')} / ${e.effectif})` },
                {
                  key: 'surv',
                  label: tr('Surveillants'),
                  render: (e) => (
                    <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                      {e.surveillantsNoms.map((n) => (
                        <Chip key={n} size="small" label={n} variant="outlined" />
                      ))}
                    </Stack>
                  ),
                },
                { key: 'statut', label: tr('Statut'), render: (e) => <StatusChip value={e.statut} /> },
              ]}
            />
          )}
        </CardContent>
      </Card>
    </>
  );
}
