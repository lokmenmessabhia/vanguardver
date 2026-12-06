import { useEffect, useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import type { Emd, Group, Role, Room, Session, SessionType } from '../../shared/types';
import { addDaysIsoShared, getSectionKey, sundayOfIso } from '../../shared/timetable';
import { apiFetch } from '../api';
import { useAuth } from '../auth/AuthProvider';
import { SEMESTER, SEMESTER_LABEL } from '../constants';
import { PageHeader } from '../components/PageHeader';
import { useI18n } from '../i18n';
import { createOfficialPdf, drawTable, drawWeekGrid } from '../utils/pdf';

const DAYS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi'];

interface Catalog {
  groups: Group[];
  teachers: { id: string; nom: string }[];
  rooms: Room[];
}

interface TeacherLoad {
  enseignantId: string;
  nom: string;
  grade: string | null;
  departement: string;
  parType: Record<SessionType, number>;
  heuresHebdo: number;
  heuresBase: number;
  chargeReference: number;
  heuresComplementaires: number;
  ponderations: Record<SessionType, number>;
}

interface RoomOccupancy {
  salle: string;
  type: string;
  capacite: number;
  occupes: number;
  total: number;
  taux: number;
  grille: ({ moduleIntitule: string; type: string; groupeLibelle: string; enseignantNom: string } | null)[][];
  creneaux: { debut: string; fin: string }[];
}

function localIso(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
const toMin = (v: string) => Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5));
const overlap = (a: { debut: string; fin: string }, b: { debut: string; fin: string }) => toMin(a.debut) < toMin(b.fin) && toMin(b.debut) < toMin(a.fin);
const dayLabel = (iso: string) => {
  const d = new Date(`${iso}T12:00:00`);
  return `${DAYS[d.getDay()] || ''} ${d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })}`;
};

/** Documents disponibles par profil (matrice RBAC : ◎ = ses propres documents). */
const DOCS_BY_ROLE: Record<Role, string[]> = {
  A1: ['D-01', 'D-02'],
  A2: ['D-03', 'D-05', 'D-02'],
  A3: ['D-01', 'D-04'],
  N1: ['D-01', 'D-02', 'D-03', 'D-04', 'D-05'],
  N2: ['D-01', 'D-02', 'D-03', 'D-04', 'D-05'],
  N3: ['D-01', 'D-02', 'D-03', 'D-04', 'D-05'],
};

export function EditionsPage() {
  const { tr } = useI18n();
  const { role, claims, user, profile } = useAuth();
  const [sessions, setSessions] = useState<Session[]>([]);
  const [emds, setEmds] = useState<Emd[]>([]);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [grid, setGrid] = useState<{ debut: string; fin: string }[]>([]);
  const [week, setWeek] = useState(sundayOfIso(localIso()));
  const [specialite, setSpecialite] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [salle, setSalle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const docs = DOCS_BY_ROLE[role || 'A1'];
  const own = role === 'A1' || role === 'A2';

  useEffect(() => {
    Promise.all([
      apiFetch<Session[]>(`/sessions?semestre=${encodeURIComponent(SEMESTER)}`),
      apiFetch<Emd[]>(`/emds?semestre=${encodeURIComponent(SEMESTER)}`).catch(() => []),
      apiFetch<Catalog>('/catalog').catch(() => null),
      apiFetch<{ grilles: { normale: { creneaux: { debut: string; fin: string }[] } | null } }>('/settings/timetable-context').catch(() => null),
    ])
      .then(([s, e, c, ctx]) => {
        setSessions(s.filter((x) => x.statut !== 'brouillon'));
        setEmds(e.filter((x) => x.statut === 'publiee'));
        setCatalog(c);
        setGrid(ctx?.grilles.normale?.creneaux || []);
      })
      .catch((err) => setError(err instanceof Error ? err.message : tr('Données indisponibles.')));
  }, [tr]);

  const weekEnd = addDaysIsoShared(week, 4);
  const weekSessions = useMemo(() => sessions.filter((s) => s.jour >= week && s.jour <= weekEnd && s.statut !== 'annulee'), [sessions, week, weekEnd]);
  const specialites = useMemo(() => {
    const set = new Map<string, string>();
    for (const g of catalog?.groups || []) set.set(`${g.departement}::${g.specialite}`, `${g.specialite} (${g.departement.replace(/^Département (d'|de |des )?/i, '')})`);
    return [...set.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [catalog]);
  const teachers = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of sessions) map.set(s.enseignantId, s.enseignantNom);
    for (const t of catalog?.teachers || []) map.set(t.id, t.nom);
    return [...map].sort((a, b) => a[1].localeCompare(b[1]));
  }, [sessions, catalog]);
  const rooms = useMemo(() => [...new Set(sessions.map((s) => s.salleCode))].sort(), [sessions]);

  const slotsFor = (list: Session[]) => (grid.length ? grid : [...new Map(list.map((s) => [s.creneau.debut, s.creneau])).values()].sort((a, b) => a.debut.localeCompare(b.debut)));
  const weekLabel = `${tr('Semaine du')} ${dayLabel(week)} ${tr('au')} ${dayLabel(weekEnd)} — ${SEMESTER_LABEL}`;
  const deptLabel = claims?.departement || '';

  async function run(fn: () => Promise<void>) {
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Édition impossible.'));
    }
  }

  const gridCell = (list: Session[], slots: { debut: string; fin: string }[], withTeacher: boolean, withGroup: boolean) => (d: number, i: number) => {
    const day = addDaysIsoShared(week, d);
    const hits = list.filter((s) => s.jour === day && overlap(s.creneau, slots[i]));
    if (!hits.length) return null;
    return hits.flatMap((s) => [
      `${s.moduleIntitule} (${s.type})`,
      ...(withGroup ? [s.sectionLabel || s.groupeLibelle] : []),
      ...(withTeacher ? [s.enseignantNom] : []),
      s.salleCode,
    ]);
  };

  // D-01 : EDT par spécialité — une grille par groupe (ses TD/TP et les CM de sa section).
  const editSpecialite = () =>
    run(async () => {
      let groups: Group[];
      if (role === 'A1') {
        groups = (catalog?.groups || []).filter((g) => (claims?.groupeIds || []).includes(g.id));
      } else {
        const [dept, spec] = specialite.split('::');
        groups = (catalog?.groups || []).filter((g) => g.departement === dept && g.specialite === spec).sort((a, b) => getSectionKey(a).localeCompare(getSectionKey(b)) || a.id.localeCompare(b.id));
      }
      if (!groups.length) throw new Error(tr('Aucun groupe à éditer.'));
      const first = groups[0];
      const { pdf, y, margin, width } = await createOfficialPdf({
        code: 'D-01',
        title: role === 'A1' ? 'Mon emploi du temps' : `Emploi du temps — ${first.specialite}`,
        subtitle: `${first.departement} — ${weekLabel}`,
        orientation: 'landscape',
      });
      groups.forEach((g, index) => {
        if (index > 0) pdf.addPage();
        const sectionKey = getSectionKey(g);
        const list = weekSessions.filter((s) => s.groupeId === g.id || (s.type === 'CM' && s.sectionKey === sectionKey));
        const top = index === 0 ? y : 16;
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(11);
        pdf.text(g.libelle.replace(/[—·]/g, '-'), margin, top);
        const slots = slotsFor(list);
        drawWeekGrid(pdf, { x: margin, y: top + 3, width: width - 2 * margin, days: DAYS, slots, cell: gridCell(list, slots, true, false) });
      });
      pdf.save(`D-01_EDT_${first.specialite}_${week}.pdf`);
    });

  // D-02 : planning des EMD par spécialité.
  const editEmds = () =>
    run(async () => {
      let list = emds;
      let title = 'Planning des EMD';
      if (!own && specialite) {
        const [dept, spec] = specialite.split('::');
        list = emds.filter((e) => e.sectionKey.startsWith(`${dept}::${spec}::`));
        title = `Planning des EMD — ${spec}`;
      } else if (role === 'A2') {
        list = emds.filter((e) => e.surveillants.includes(user?.uid || ''));
        title = 'Mes surveillances d’EMD';
      }
      list = [...list].sort((a, b) => (a.jour + a.creneau.debut).localeCompare(b.jour + b.creneau.debut));
      const { pdf, y, margin } = await createOfficialPdf({ code: 'D-02', title, subtitle: `${deptLabel} — ${SEMESTER_LABEL} — ${list.length} épreuve(s)`, orientation: 'landscape' });
      drawTable(pdf, {
        x: margin,
        y,
        widths: [36, 24, 62, 60, 34, 52],
        header: ['Date', 'Créneau', 'Matière', 'Section', 'Salle(s)', 'Surveillants'],
        rows: list.map((e) => [dayLabel(e.jour), `${e.creneau.debut}-${e.creneau.fin}`, e.moduleIntitule, e.sectionLabel, `${e.salles.join(', ')} (${e.capacite} pl.)`, e.surveillantsNoms.join(', ')]),
      });
      pdf.save(`D-02_EMD_${specialite.split('::')[1] || 'planning'}.pdf`);
    });

  // D-03 : EDT par enseignant (grille de la semaine).
  const editTeacher = () =>
    run(async () => {
      const id = role === 'A2' ? user?.uid || '' : teacherId;
      const nom = role === 'A2' ? profile?.nom || '' : teachers.find(([t]) => t === id)?.[1] || id;
      const list = weekSessions.filter((s) => s.enseignantId === id);
      const { pdf, y, margin, width } = await createOfficialPdf({ code: 'D-03', title: `Emploi du temps — ${nom}`, subtitle: `${deptLabel} — ${weekLabel} — ${list.length} séance(s)`, orientation: 'landscape' });
      const slots = slotsFor(list);
      drawWeekGrid(pdf, { x: margin, y, width: width - 2 * margin, days: DAYS, slots, cell: gridCell(list, slots, false, true) });
      pdf.save(`D-03_EDT_${nom.replace(/\s+/g, '_')}_${week}.pdf`);
    });

  // D-04 : plan d'occupation d'une salle (créneaux occupés / libres, taux).
  const editRoom = () =>
    run(async () => {
      const { salles, semaine } = await apiFetch<{ semaine: string; salles: RoomOccupancy[] }>(`/stats/salles?salle=${encodeURIComponent(salle)}`);
      const r = salles[0];
      if (!r) throw new Error(tr('Salle hors du périmètre (non attribuée au département).'));
      const { pdf, y, margin, width } = await createOfficialPdf({
        code: 'D-04',
        title: `Plan d’occupation — salle ${r.salle}`,
        subtitle: `${r.type} · ${r.capacite} places — semaine du ${dayLabel(semaine)} — occupation ${Math.round(r.taux * 100)} % (${r.occupes} / ${r.total} créneaux)`,
        orientation: 'landscape',
      });
      const end = drawWeekGrid(pdf, {
        x: margin,
        y,
        width: width - 2 * margin,
        days: DAYS,
        slots: r.creneaux,
        emptyLabel: 'Libre',
        cell: (d, i) => {
          const s = r.grille[d]?.[i];
          return s ? [`${s.moduleIntitule} (${s.type})`, s.groupeLibelle, s.enseignantNom] : null;
        },
      });
      pdf.setFontSize(9);
      pdf.setFont('helvetica', 'normal');
      pdf.text(`Taux d'occupation = créneaux occupés / créneaux de la grille = ${r.occupes} / ${r.total} = ${Math.round(r.taux * 100)} %`, margin, end + 8);
      pdf.save(`D-04_occupation_${r.salle}.pdf`);
    });

  // D-05 : volume horaire hebdomadaire d'un enseignant (RG-15) et écart à la référence (RG-18).
  const editVolume = () =>
    run(async () => {
      const { charges, semaine } = await apiFetch<{ semaine: string; charges: TeacherLoad[] }>('/stats/charges');
      const c = role === 'A2' ? charges[0] : charges.find((x) => x.enseignantId === teacherId);
      if (!c) throw new Error(tr('Enseignant introuvable.'));
      const n = { CM: c.parType.CM / 1.5, TD: c.parType.TD / 1.5, TP: c.parType.TP / 1.5 };
      const ecart = Math.round((c.heuresBase - c.chargeReference) * 10) / 10;
      const { pdf, y, margin } = await createOfficialPdf({ code: 'D-05', title: `Volume horaire hebdomadaire — ${c.nom}`, subtitle: `${c.departement} — ${c.grade || 'grade non renseigné'} — semaine du ${dayLabel(semaine)}` });
      let next = drawTable(pdf, {
        x: margin,
        y,
        widths: [40, 34, 40, 68],
        header: ['Type', 'Séances / semaine', 'Pondération', 'Heures (séances × pondération × 1,5 h)'],
        rows: (['CM', 'TD', 'TP'] as SessionType[]).map((t) => [t, String(n[t]), String(c.ponderations[t]), `${Math.round(n[t] * c.ponderations[t] * 1.5 * 100) / 100} h`]),
      });
      next += 8;
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(10);
      const lines = [
        `Formule RG-15 : (${n.CM} + ${n.TD} × ${c.ponderations.TD} + ${n.TP} × ${c.ponderations.TP}) × 1,5 h = ${c.heuresBase} h`,
        `Charge de référence du grade (RG-18) : ${c.chargeReference} h`,
        `Écart : ${ecart > 0 ? '+' : ''}${ecart} h — ${ecart > 0 ? 'surcharge (heures complémentaires)' : ecart < -c.chargeReference / 2 ? 'sous-charge' : 'conforme'}`,
      ];
      lines.forEach((l, i) => pdf.text(l.replace(/×/g, 'x'), margin, next + i * 6));
      pdf.save(`D-05_volume_${c.nom.replace(/\s+/g, '_')}.pdf`);
    });

  const cards = [
    {
      code: 'D-01',
      title: role === 'A1' ? 'Mon emploi du temps' : 'Emploi du temps par spécialité',
      body: role === 'A1' ? 'La grille de la semaine de votre groupe.' : 'Une grille par groupe de la spécialité (TD/TP du groupe et CM de sa section).',
      control:
        role === 'A1' ? null : (
          <TextField select size="small" label={tr('Spécialité')} value={specialite} onChange={(e) => setSpecialite(e.target.value)} fullWidth>
            {specialites.map(([key, label]) => (
              <MenuItem key={key} value={key}>{label}</MenuItem>
            ))}
          </TextField>
        ),
      disabled: role !== 'A1' && !specialite,
      onClick: editSpecialite,
    },
    {
      code: 'D-02',
      title: role === 'A2' ? 'Mes surveillances d’EMD' : role === 'A1' ? 'Mes EMD' : 'Planning des EMD par spécialité',
      body: 'Matière, date, créneau, salle, section et surveillants des épreuves publiées.',
      control: own ? null : (
        <TextField select size="small" label={tr('Spécialité')} value={specialite} onChange={(e) => setSpecialite(e.target.value)} fullWidth>
          {specialites.map(([key, label]) => (
            <MenuItem key={key} value={key}>{label}</MenuItem>
          ))}
        </TextField>
      ),
      disabled: !emds.length || (!own && !specialite),
      onClick: editEmds,
    },
    {
      code: 'D-03',
      title: role === 'A2' ? 'Mon emploi du temps' : 'Emploi du temps par enseignant',
      body: 'Grille de la semaine : matière, type, groupe, salle.',
      control:
        role === 'A2' ? null : (
          <TextField select size="small" label={tr('Enseignant')} value={teacherId} onChange={(e) => setTeacherId(e.target.value)} fullWidth>
            {teachers.map(([id, nom]) => (
              <MenuItem key={id} value={id}>{nom}</MenuItem>
            ))}
          </TextField>
        ),
      disabled: role !== 'A2' && !teacherId,
      onClick: editTeacher,
    },
    {
      code: 'D-04',
      title: 'Plan d’occupation d’une salle',
      body: 'Créneaux occupés et libres de la semaine, taux = créneaux occupés / créneaux de la grille.',
      control: (
        <TextField select size="small" label={tr('Salle')} value={salle} onChange={(e) => setSalle(e.target.value)} fullWidth>
          {rooms.map((code) => (
            <MenuItem key={code} value={code}>{code}</MenuItem>
          ))}
        </TextField>
      ),
      disabled: !salle,
      onClick: editRoom,
    },
    {
      code: 'D-05',
      title: role === 'A2' ? 'Mon volume horaire' : 'Volume horaire d’un enseignant',
      body: 'Détail CM, TD, TP, pondérations, total (RG-15) et écart à la charge de référence (RG-18).',
      control:
        role === 'A2' ? null : (
          <TextField select size="small" label={tr('Enseignant')} value={teacherId} onChange={(e) => setTeacherId(e.target.value)} fullWidth>
            {teachers.map(([id, nom]) => (
              <MenuItem key={id} value={id}>{nom}</MenuItem>
            ))}
          </TextField>
        ),
      disabled: role !== 'A2' && !teacherId,
      onClick: editVolume,
    },
  ].filter((c) => docs.includes(c.code));

  return (
    <>
      <PageHeader
        title="Éditions"
        subtitle="Documents officiels au format PDF, à l’en-tête de l’université et du département, générés à partir des données publiées."
        actions={
          <TextField
            size="small"
            type="date"
            label={tr('Semaine du')}
            InputLabelProps={{ shrink: true }}
            value={week}
            onChange={(e) => e.target.value && setWeek(sundayOfIso(e.target.value))}
          />
        }
      />
      {error && <Alert severity="error" onClose={() => setError(null)} sx={{ mb: 2 }}>{error}</Alert>}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr', xl: 'repeat(3, 1fr)' }, gap: 2 }}>
        {cards.map((doc) => (
          <Card key={doc.code} variant="outlined">
            <CardContent sx={{ height: '100%', display: 'flex', flexDirection: 'column', gap: 1.5 }}>
              <Box>
                <Typography color="text.secondary" sx={{ fontSize: '0.8rem', fontVariantNumeric: 'tabular-nums' }}>{doc.code}</Typography>
                <Typography variant="h3">{tr(doc.title)}</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>{tr(doc.body)}</Typography>
              </Box>
              {doc.control}
              <Stack direction="row" sx={{ mt: 'auto' }}>
                <Button variant="contained" startIcon={<PictureAsPdfIcon />} disabled={doc.disabled} onClick={() => void doc.onClick()}>
                  {tr('Générer le PDF')}
                </Button>
              </Stack>
            </CardContent>
          </Card>
        ))}
      </Box>
    </>
  );
}
