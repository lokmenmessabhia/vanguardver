import { useEffect, useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import FormControlLabel from '@mui/material/FormControlLabel';
import LinearProgress from '@mui/material/LinearProgress';
import Link from '@mui/material/Link';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import {
  compensationAllowed,
  decide,
  semesterAcquired,
  semesterCredits,
  unitAcquired,
  type Niveau,
  type SimSemester,
} from '../../shared/lmdRules';
import { useI18n } from '../i18n';

/** Maquette type d'une licence / d'un master en informatique (30 crédits par semestre). */
const CURRICULUM: { label: string; niveau: Niveau; units: { type: 'UEF' | 'UEM' | 'UED' | 'UET'; intitule: string; modules: [string, number][] }[] }[] = [
  { label: 'S1', niveau: 'L1', units: [
    { type: 'UEF', intitule: 'UEF 1 — Mathématiques', modules: [['Analyse 1', 6], ['Algèbre 1', 5]] },
    { type: 'UEF', intitule: 'UEF 2 — Informatique', modules: [['Algorithmique et structures de données 1', 6], ['Structure machine 1', 5]] },
    { type: 'UEM', intitule: 'UEM — Méthodologie', modules: [['Physique 1', 4]] },
    { type: 'UET', intitule: 'UET — Transversale', modules: [['Langue étrangère 1', 2], ['Terminologie scientifique', 2]] },
  ] },
  { label: 'S2', niveau: 'L1', units: [
    { type: 'UEF', intitule: 'UEF 1 — Mathématiques', modules: [['Analyse 2', 6], ['Algèbre 2', 5]] },
    { type: 'UEF', intitule: 'UEF 2 — Informatique', modules: [['Algorithmique et structures de données 2', 6], ['Structure machine 2', 5]] },
    { type: 'UEM', intitule: 'UEM — Méthodologie', modules: [['Physique 2', 4]] },
    { type: 'UET', intitule: 'UET — Transversale', modules: [['Langue étrangère 2', 2], ['Introduction aux TIC', 2]] },
  ] },
  { label: 'S3', niveau: 'L2', units: [
    { type: 'UEF', intitule: 'UEF 1', modules: [['Architecture des ordinateurs', 6], ['Structures de données', 6]] },
    { type: 'UEF', intitule: 'UEF 2', modules: [['Systèmes d’information', 5], ['Théorie des graphes', 5]] },
    { type: 'UEM', intitule: 'UEM', modules: [['Méthodes numériques', 4]] },
    { type: 'UET', intitule: 'UET', modules: [['Logique mathématique', 2], ['Langue étrangère 3', 2]] },
  ] },
  { label: 'S4', niveau: 'L2', units: [
    { type: 'UEF', intitule: 'UEF 1', modules: [['Théorie des langages', 6], ['Systèmes d’exploitation 1', 6]] },
    { type: 'UEF', intitule: 'UEF 2', modules: [['Bases de données', 5], ['Réseaux', 5]] },
    { type: 'UEM', intitule: 'UEM', modules: [['Programmation orientée objet', 4]] },
    { type: 'UET', intitule: 'UET', modules: [['Développement web', 2], ['Langue étrangère 4', 2]] },
  ] },
  { label: 'S5', niveau: 'L3', units: [
    { type: 'UEF', intitule: 'UEF 1', modules: [['Systèmes d’exploitation 2', 6], ['Compilation', 6]] },
    { type: 'UEF', intitule: 'UEF 2', modules: [['Génie logiciel', 5], ['Interface homme-machine', 5]] },
    { type: 'UEM', intitule: 'UEM', modules: [['Programmation linéaire', 4]] },
    { type: 'UET', intitule: 'UET', modules: [['Probabilités et statistiques', 2], ['Anglais scientifique', 2]] },
  ] },
  { label: 'S6', niveau: 'L3', units: [
    { type: 'UEF', intitule: 'UEF 1', modules: [['Applications mobiles', 6], ['Sécurité informatique', 6]] },
    { type: 'UEF', intitule: 'UEF 2', modules: [['Intelligence artificielle', 5], ['Données semi-structurées', 5]] },
    { type: 'UEM', intitule: 'UEM', modules: [['Projet de fin d’études', 4]] },
    { type: 'UET', intitule: 'UET', modules: [['Rédaction scientifique', 2], ['Entrepreneuriat', 2]] },
  ] },
  { label: 'S1 (M1)', niveau: 'M1', units: [
    { type: 'UEF', intitule: 'UEF 1', modules: [['Algorithmique avancée', 6], ['Apprentissage automatique', 6]] },
    { type: 'UEF', intitule: 'UEF 2', modules: [['Systèmes distribués', 5], ['Bases de données avancées', 5]] },
    { type: 'UEM', intitule: 'UEM', modules: [['Méthodologie de recherche', 4]] },
    { type: 'UET', intitule: 'UET', modules: [['Anglais', 2], ['Éthique et déontologie', 2]] },
  ] },
  { label: 'S2 (M1)', niveau: 'M1', units: [
    { type: 'UEF', intitule: 'UEF 1', modules: [['Sécurité des réseaux', 6], ['Cloud computing', 6]] },
    { type: 'UEF', intitule: 'UEF 2', modules: [['Fouille de données', 5], ['Vision par ordinateur', 5]] },
    { type: 'UEM', intitule: 'UEM', modules: [['Projet tutoré', 4]] },
    { type: 'UET', intitule: 'UET', modules: [['Communication', 2], ['Anglais 2', 2]] },
  ] },
  { label: 'S3 (M2)', niveau: 'M2', units: [
    { type: 'UEF', intitule: 'UEF 1', modules: [['Apprentissage profond', 6], ['Big Data', 6]] },
    { type: 'UEF', intitule: 'UEF 2', modules: [['Systèmes embarqués', 5], ['Architecture logicielle', 5]] },
    { type: 'UEM', intitule: 'UEM', modules: [['Séminaires', 4]] },
    { type: 'UET', intitule: 'UET', modules: [['Veille technologique', 2], ['Gestion de projet', 2]] },
  ] },
  { label: 'S4 (M2)', niveau: 'M2', units: [
    { type: 'UEF', intitule: 'Mémoire', modules: [['Stage et mémoire de fin d’études', 30]] },
  ] },
];

const LICENCE: Niveau[] = ['L1', 'L2', 'L3'];
const MASTER: Niveau[] = ['M1', 'M2'];

function build(niveau: Niveau, debtNames: string[]): SimSemester[] {
  const levels = LICENCE.includes(niveau) ? LICENCE.slice(0, LICENCE.indexOf(niveau) + 1) : MASTER.slice(0, MASTER.indexOf(niveau) + 1);
  const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  return CURRICULUM.filter((s) => levels.includes(s.niveau)).map((s) => ({
    id: s.label,
    label: s.label,
    niveau: s.niveau,
    acquisParCompensation: false,
    units: s.units.map((u, ui) => ({
      id: `${s.label}-${ui}`,
      type: u.type,
      intitule: u.intitule,
      acquiseParCompensation: false,
      modules: u.modules.map(([intitule, credits], mi) => ({
        id: `${s.label}-${ui}-${mi}`,
        intitule,
        credits,
        // Situation réelle : les matières en dette de l'étudiant sont pré-cochées « non acquises ».
        acquis: !debtNames.some((d) => norm(d) === norm(intitule)),
      })),
    })),
  }));
}

const VERDICT_STYLE = {
  passage: { severity: 'success', color: 'success' },
  diplome: { severity: 'success', color: 'success' },
  passage_dettes: { severity: 'warning', color: 'warning' },
  redoublement: { severity: 'error', color: 'error' },
  exclusion: { severity: 'error', color: 'error' },
} as const;

/**
 * Simulateur de progression (arrêtés n° 171 et n° 1023 de 2023) : l'étudiant coche les matières,
 * unités et semestres acquis et voit sa décision (passage, passage avec dettes, redoublement,
 * exclusion), ses crédits et ses matières en dette. Aucune note n'est saisie ni enregistrée.
 */
export function DebtSimulator({ debtModules, defaultLevel = 'L3' }: { debtModules: string[]; defaultLevel?: Niveau }) {
  const { tr } = useI18n();
  const [niveau, setNiveau] = useState<Niveau>(defaultLevel);
  const [inscription, setInscription] = useState(1);
  const [semesters, setSemesters] = useState<SimSemester[]>(() => build(defaultLevel, debtModules));

  useEffect(() => {
    setSemesters(build(niveau, debtModules));
  }, [niveau, debtModules]);

  const decision = useMemo(() => decide(niveau, semesters, inscription, inscription), [niveau, semesters, inscription]);
  const style = VERDICT_STYLE[decision.verdict];
  const cumulMax = LICENCE.includes(niveau) ? 180 : 120;

  const update = (fn: (s: SimSemester[]) => void) =>
    setSemesters((current) => {
      const next = structuredClone(current);
      fn(next);
      return next;
    });

  return (
    <Card variant="outlined">
      <CardContent>
        <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={2} sx={{ mb: 2 }}>
          <Box sx={{ maxWidth: 640 }}>
            <Typography variant="h3">{tr('Simulateur de progression et de dettes')}</Typography>
            <Typography color="text.secondary" sx={{ fontSize: '0.88rem', mt: 0.5 }}>
              {tr('Cochez les matières acquises (ou une unité / un semestre acquis par compensation, moyenne ≥ 10) : la décision est calculée selon les arrêtés n° 171 et n° 1023 de 2023. Aucune note n’est saisie ni enregistrée ; vos résultats officiels sont dans PROGRES.')}
            </Typography>
          </Box>
          <Stack direction="row" spacing={1} alignItems="flex-start">
            <TextField select size="small" label={tr('Niveau cette année')} value={niveau} onChange={(e) => setNiveau(e.target.value as Niveau)} sx={{ minWidth: 130 }}>
              {[...LICENCE, ...MASTER].map((n) => (
                <MenuItem key={n} value={n}>{n}</MenuItem>
              ))}
            </TextField>
            <TextField
              select
              size="small"
              label={tr(MASTER.includes(niveau) ? 'Année de master' : 'Inscription n°')}
              value={inscription}
              onChange={(e) => setInscription(Number(e.target.value))}
              sx={{ minWidth: 120 }}
            >
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <MenuItem key={n} value={n}>{n}</MenuItem>
              ))}
            </TextField>
            <Button aria-label={tr('Réinitialiser')} onClick={() => setSemesters(build(niveau, debtModules))} sx={{ minWidth: 40 }}>
              <RestartAltIcon />
            </Button>
          </Stack>
        </Stack>

        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1.6fr) minmax(300px, 1fr)' }, gap: 2, alignItems: 'start' }}>
          {/* Saisie : semestres → unités → matières */}
          <Stack spacing={1.5}>
            {semesters.map((s, si) => {
              const credits = semesterCredits(s);
              const acquired = semesterAcquired(s);
              return (
                <Box key={s.id} sx={{ border: 1, borderColor: acquired ? 'success.light' : 'divider', borderRadius: 1, overflow: 'hidden' }}>
                  <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} sx={{ px: 1.5, py: 1, bgcolor: 'action.hover' }} spacing={1}>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <Typography sx={{ fontWeight: 700 }}>{s.label}</Typography>
                      <Chip size="small" label={`${credits} / 30 ${tr('crédits')}`} color={acquired ? 'success' : credits >= 15 ? 'warning' : 'error'} variant="outlined" />
                    </Stack>
                    {compensationAllowed(s) ? (
                      <FormControlLabel
                        control={<Switch size="small" checked={s.acquisParCompensation} onChange={(e) => update((all) => { all[si].acquisParCompensation = e.target.checked; })} />}
                        label={<Typography sx={{ fontSize: '0.82rem' }}>{tr('Semestre acquis par compensation')}</Typography>}
                      />
                    ) : (
                      <Typography sx={{ fontSize: '0.78rem' }} color="text.secondary">{tr('Master 2 : sans compensation')}</Typography>
                    )}
                  </Stack>
                  <Box sx={{ p: 1.25, display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1 }}>
                    {s.units.map((u, ui) => {
                      const uOk = unitAcquired(u);
                      return (
                        <Box key={u.id} sx={{ border: 1, borderColor: 'divider', borderRadius: 1, p: 1, opacity: s.acquisParCompensation && compensationAllowed(s) ? 0.6 : 1 }}>
                          <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                            <Typography sx={{ fontSize: '0.8rem', fontWeight: 600 }}>{u.intitule}</Typography>
                            {uOk && <Chip size="small" color="success" label={tr('acquise')} sx={{ height: 20 }} />}
                          </Stack>
                          {u.modules.map((m, mi) => (
                            <FormControlLabel
                              key={m.id}
                              sx={{ display: 'flex', mr: 0, '& .MuiFormControlLabel-label': { fontSize: '0.84rem', flex: 1 } }}
                              control={
                                <Checkbox
                                  size="small"
                                  checked={m.acquis}
                                  onChange={(e) => update((all) => { all[si].units[ui].modules[mi].acquis = e.target.checked; })}
                                />
                              }
                              label={
                                <Stack direction="row" justifyContent="space-between" spacing={1}>
                                  <span>{m.intitule}</span>
                                  <Typography component="span" color="text.secondary" sx={{ fontSize: '0.78rem', whiteSpace: 'nowrap' }}>{m.credits} cr.</Typography>
                                </Stack>
                              }
                            />
                          ))}
                          {compensationAllowed(s) && u.modules.length > 1 && (
                            <FormControlLabel
                              sx={{ mt: 0.25 }}
                              control={<Switch size="small" checked={u.acquiseParCompensation} onChange={(e) => update((all) => { all[si].units[ui].acquiseParCompensation = e.target.checked; })} />}
                              label={<Typography sx={{ fontSize: '0.76rem' }} color="text.secondary">{tr('Unité acquise par compensation')}</Typography>}
                            />
                          )}
                        </Box>
                      );
                    })}
                  </Box>
                </Box>
              );
            })}
          </Stack>

          {/* Résultat */}
          <Box sx={{ position: { lg: 'sticky' }, top: { lg: 80 } }}>
            <Alert severity={style.severity} sx={{ mb: 1.5 }}>
              <Typography sx={{ fontWeight: 700 }}>{tr(decision.titre)}</Typography>
              <Typography sx={{ fontSize: '0.86rem', mt: 0.25 }}>{decision.explication}</Typography>
            </Alert>
            <Box sx={{ mb: 2 }}>
              <Stack direction="row" justifyContent="space-between">
                <Typography sx={{ fontSize: '0.85rem', fontWeight: 600 }}>{tr('Crédits cumulés')}</Typography>
                <Typography sx={{ fontSize: '0.85rem', fontVariantNumeric: 'tabular-nums' }}>{decision.creditsCumules} / {cumulMax}</Typography>
              </Stack>
              <LinearProgress
                variant="determinate"
                value={Math.min(100, (decision.creditsCumules / cumulMax) * 100)}
                color={style.color}
                sx={{ height: 8, borderRadius: 4, mt: 0.5 }}
              />
              <Typography color="text.secondary" sx={{ fontSize: '0.78rem', mt: 0.5 }}>
                {tr('Seuil appliqué')} : {decision.seuil} {tr('crédits')} · {tr('cette année')} : {decision.creditsAnnee} / 60
              </Typography>
            </Box>
            <Typography sx={{ fontWeight: 600, fontSize: '0.9rem', mb: 0.5 }}>
              {tr('Matières en dette')} ({decision.dettes.length})
            </Typography>
            {!decision.dettes.length ? (
              <Typography color="text.secondary" sx={{ fontSize: '0.85rem' }}>{tr('Aucune matière à repasser.')}</Typography>
            ) : (
              <Stack spacing={0.5} sx={{ mb: 1.5 }}>
                {decision.dettes.map((d) => (
                  <Stack key={`${d.semestre}-${d.module}`} direction="row" justifyContent="space-between" spacing={1} sx={{ fontSize: '0.84rem', borderBottom: 1, borderColor: 'divider', py: 0.5 }}>
                    <span>{d.module}</span>
                    <Typography component="span" color="text.secondary" sx={{ fontSize: '0.78rem', whiteSpace: 'nowrap' }}>{d.semestre} · {d.credits} cr.</Typography>
                  </Stack>
                ))}
              </Stack>
            )}
            {decision.consequences.length > 0 && (
              <Box component="ul" sx={{ pl: 2.25, my: 1, '& li': { fontSize: '0.84rem', mb: 0.5 } }}>
                {decision.consequences.map((c) => (
                  <li key={c}>{tr(c)}</li>
                ))}
              </Box>
            )}
            <Typography color="text.secondary" sx={{ fontSize: '0.75rem', mt: 1.5 }}>
              {tr('Sources')} :{' '}
              <Link href="https://ummto.dz/fgc/wp-content/uploads/2023/10/Avis-aux-etudiants-GM-cycles-Licences-Master-et-Ingenieurs-resume-de-la-reglementation.pdf" target="_blank" rel="noopener">
                {tr('résumé de l’arrêté n° 1023 du 25 juillet 2023 modifiant l’arrêté n° 171 du 9 février 2023 (UMMTO)')}
              </Link>
              . {tr('Le règlement de votre établissement et la délibération du jury font foi.')}
            </Typography>
          </Box>
        </Box>
      </CardContent>
    </Card>
  );
}
