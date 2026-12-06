import { useCallback, useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { Link as RouterLink } from 'react-router-dom';
import type { Emd } from '../../shared/types';
import { apiFetch } from '../api';
import { useAuth } from '../auth/AuthProvider';
import { PageHeader } from '../components/PageHeader';
import { LiveBadge } from '../components/LiveBadge';
import { BarChart, ChartHeader, DonutChart, HorizontalBarChart, ProgressRing, StatCard, chartPalette } from '../components/charts';
import { useRealtimeTableSync } from '../hooks/useRealtimeTableSync';
import { useI18n } from '../i18n';

interface StatsOverview {
  departements: string[];
  departementsDisponibles: string[];
  kpis: {
    tauxPresence: number;
    seancesTenues: number;
    absences: number;
    absencesInjustifiees: number;
    etudiantsAlerte: number;
    etudiantsPreavis: number;
    justificatifsEnAttente: number;
    absencesEnseignants: number;
    absencesEnseignantsEnAttente: number;
    emdPublies: number;
    etudiants: number;
  };
  presenceParSemaine: { semaine: string; taux: number; absences: number; seances: number }[];
  parDepartement: { departement: string; tauxPresence: number; alertes: number; preavis: number; absencesEnseignants: number; seancesTenues: number }[];
  parModule: { moduleId: string; intitule: string; departement: string; tauxPresence: number; absencesInjustifiees: number; alertes: number; seancesTenues: number }[];
  justificatifs: { en_attente: number; accepte: number; refuse: number };
  absencesEnseignants: {
    parStatut: Record<string, number>;
    parEnseignant: { nom: string; total: number; injustifiees: number }[];
    parMatiere: { intitule: string; total: number }[];
    aRattraper: number;
  };
  occupationSalles: { salle: string; heures: number; taux: number; occupes: number; total: number }[];
  parGroupe: { groupeId: string; libelle: string; departement: string; tauxPresence: number; alertes: number; seancesTenues: number }[];
  voeux: { departement: string; titre: string; soumis: number; attendus: number; couverture: number; surcharges: number; sousCharges: number; statut: string }[];
  prochainsEmd: Emd[];
}

const shortDept = (d: string) => d.replace(/^Département (d'|de |des )?/i, '');
const pct = (n: number) => `${Math.round(n * 100)} %`;

const AE_LABELS: Record<string, { label: string; color: string }> = {
  presumee: { label: 'Présumées', color: chartPalette.amber },
  declaree: { label: 'Déclarées', color: chartPalette.azure },
  regularisee: { label: 'Régularisées', color: chartPalette.muted },
  justifiee: { label: 'Justifiées', color: chartPalette.green },
  injustifiee: { label: 'Non justifiées', color: chartPalette.red },
};

export function StatsPage() {
  const { role } = useAuth();
  const { tr, lang } = useI18n();
  const locale = lang === 'ar' ? 'ar-DZ' : lang === 'en' ? 'en-US' : 'fr-FR';
  const [departement, setDepartement] = useState('');
  const [data, setData] = useState<StatsOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const canPickDept = role === 'N2' || role === 'N3';

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const query = departement ? `?departement=${encodeURIComponent(departement)}` : '';
      setData(await apiFetch<StatsOverview>(`/stats/overview${query}`));
      setUpdatedAt(new Date());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Statistiques indisponibles.'));
    } finally {
      setRefreshing(false);
    }
  }, [departement, tr]);

  useEffect(() => {
    void load();
  }, [load]);

  // Temps réel : appels, justificatifs, séances, absences enseignants et EMD recalculent les graphiques.
  useRealtimeTableSync(['presences', 'justificatifs', 'seances', 'absences_enseignants', 'emds', 'modules'], () => void load(), true, 1500);

  const multiDept = (data?.departements.length || 0) > 1;
  const weekLabel = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'short' });

  return (
    <>
      <PageHeader
        title="Statistiques"
        subtitle={
          role === 'N1'
            ? 'Assiduité, justificatifs, absences des enseignants et occupation des salles de votre département.'
            : 'Vue d’ensemble de la faculté, département par département.'
        }
        actions={<LiveBadge updatedAt={updatedAt} refreshing={refreshing} />}
      />

      {canPickDept && data && (
        <Stack direction="row" spacing={1} sx={{ mb: 2.5, overflowX: 'auto', pb: 0.5 }} role="tablist" aria-label={tr('Choisir un département')}>
          <Chip
            label={role === 'N3' ? tr('Toute l’université') : tr('Toute la faculté')}
            color={!departement ? 'primary' : 'default'}
            variant={!departement ? 'filled' : 'outlined'}
            onClick={() => setDepartement('')}
            role="tab"
            aria-selected={!departement}
            sx={{ minHeight: 40, px: 0.5 }}
          />
          {data.departementsDisponibles.map((d) => (
            <Chip
              key={d}
              label={shortDept(d)}
              color={departement === d ? 'primary' : 'default'}
              variant={departement === d ? 'filled' : 'outlined'}
              onClick={() => setDepartement(d)}
              role="tab"
              aria-selected={departement === d}
              sx={{ minHeight: 40, px: 0.5 }}
            />
          ))}
        </Stack>
      )}

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {!data ? (
        <Box sx={{ display: 'grid', placeItems: 'center', py: 8 }}><CircularProgress aria-label={tr('Chargement')} /></Box>
      ) : (
        <>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' }, gap: 2, mb: 2 }}>
            <StatCard label={tr('Taux de présence')} value={pct(data.kpis.tauxPresence)} helper={`${data.kpis.seancesTenues} ${tr('séances tenues')}`} />
            <StatCard
              label={tr('Étudiants en alerte')}
              value={data.kpis.etudiantsAlerte}
              helper={`${data.kpis.etudiantsPreavis} ${tr('au préavis')}`}
              accent={data.kpis.etudiantsAlerte ? chartPalette.red : undefined}
            />
            <StatCard label={tr('Justificatifs à traiter')} value={data.kpis.justificatifsEnAttente} helper={`${data.kpis.absencesInjustifiees} ${tr('absences injustifiées')}`} />
            <StatCard
              label={tr('Absences enseignants')}
              value={data.kpis.absencesEnseignants}
              helper={`${data.kpis.absencesEnseignantsEnAttente} ${tr('en attente de décision')}`}
            />
          </Box>

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '2fr 1fr' }, gap: 2, mb: 2 }}>
            <Card>
              <CardContent>
                <ChartHeader title={tr('Présence semaine par semaine')} subtitle={tr('Part des étudiants présents aux séances tenues. En rouge : sous 95 %.')} />
                <BarChart
                  data={data.presenceParSemaine.map((w) => ({
                    label: weekLabel(w.semaine),
                    value: Math.round(w.taux * 1000) / 10,
                    color: w.taux < 0.95 ? chartPalette.red : chartPalette.green,
                    hint: `${tr('Semaine du')} ${weekLabel(w.semaine)} : ${pct(w.taux)} (${w.absences} ${tr('absences')}, ${w.seances} ${tr('séances')})`,
                  }))}
                  unit=" %"
                  emptyLabel={tr('Aucune séance tenue pour le moment.')}
                />
              </CardContent>
            </Card>
            <Card>
              <CardContent sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5 }}>
                <ChartHeader title={tr('Assiduité globale')} subtitle={`${data.kpis.etudiants} ${tr('étudiants suivis')}`} />
                <ProgressRing
                  value={Math.round(data.kpis.tauxPresence * 100)}
                  label={pct(data.kpis.tauxPresence)}
                  caption={tr('présents')}
                  color={data.kpis.tauxPresence < 0.95 ? chartPalette.amber : chartPalette.green}
                  size={150}
                />
                <Typography color="text.secondary" sx={{ fontSize: '0.85rem', textAlign: 'center' }}>
                  {data.kpis.absences} {tr('absences, dont')} {data.kpis.absencesInjustifiees} {tr('sans justificatif accepté')}
                </Typography>
              </CardContent>
            </Card>
          </Box>

          {multiDept && (
            <Card sx={{ mb: 2 }}>
              <CardContent>
                <ChartHeader title={tr('Comparaison des départements')} subtitle={tr('Taux de présence ; touchez un département pour le détailler.')} />
                <HorizontalBarChart
                  data={data.parDepartement.map((d) => ({
                    label: `${shortDept(d.departement)} — ${d.alertes} ${tr('alerte(s)')}`,
                    value: Math.round(d.tauxPresence * 1000) / 10,
                    color: d.tauxPresence < 0.95 ? chartPalette.amber : chartPalette.navy,
                    hint: `${d.departement} : ${pct(d.tauxPresence)}, ${d.alertes} ${tr('en alerte')}, ${d.absencesEnseignants} ${tr('absences enseignants')}`,
                  }))}
                  unit=" %"
                  max={100}
                />
                <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mt: 2 }}>
                  {data.parDepartement.map((d) => (
                    <Button key={d.departement} size="small" variant="outlined" onClick={() => setDepartement(d.departement)}>
                      {tr('Détailler')} {shortDept(d.departement)}
                    </Button>
                  ))}
                </Stack>
              </CardContent>
            </Card>
          )}

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' }, gap: 2, mb: 2 }}>
            <Card>
              <CardContent>
                <ChartHeader
                  title={tr('Modules les plus touchés')}
                  subtitle={tr('Absences injustifiées par module (séances comptées selon la règle du module).')}
                  action={<Button component={RouterLink} to="/justificatifs" size="small">{tr('Voir les alertes')}</Button>}
                />
                <HorizontalBarChart
                  data={[...data.parModule]
                    .sort((a, b) => b.absencesInjustifiees - a.absencesInjustifiees)
                    .slice(0, 8)
                    .map((m) => ({
                      label: multiDept ? `${m.intitule} (${shortDept(m.departement)})` : m.intitule,
                      value: m.absencesInjustifiees,
                      color: m.alertes ? chartPalette.red : chartPalette.azure,
                      hint: `${m.intitule} : ${m.absencesInjustifiees} ${tr('absences injustifiées')}, ${m.alertes} ${tr('étudiant(s) en alerte')}, ${tr('présence')} ${pct(m.tauxPresence)}`,
                    }))}
                />
              </CardContent>
            </Card>
            <Card>
              <CardContent>
                <ChartHeader
                  title={tr('Justificatifs')}
                  subtitle={tr('Décisions sur les justificatifs déposés par les étudiants.')}
                  action={<Button component={RouterLink} to="/justificatifs" size="small">{tr('Traiter')}</Button>}
                />
                <DonutChart
                  segments={[
                    { label: tr('En attente'), value: data.justificatifs.en_attente, color: chartPalette.amber },
                    { label: tr('Acceptés'), value: data.justificatifs.accepte, color: chartPalette.green },
                    { label: tr('Refusés'), value: data.justificatifs.refuse, color: chartPalette.red },
                  ]}
                  centerValue={data.justificatifs.en_attente + data.justificatifs.accepte + data.justificatifs.refuse}
                  centerLabel={tr('déposés')}
                />
              </CardContent>
            </Card>
          </Box>

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' }, gap: 2, mb: 2 }}>
            <Card>
              <CardContent>
                <ChartHeader
                  title={tr('Absences des enseignants')}
                  subtitle={tr('Par décision ; liste des enseignants les plus concernés.')}
                  action={<Button component={RouterLink} to="/absences-enseignants" size="small">{tr('Ouvrir')}</Button>}
                />
                <DonutChart
                  segments={Object.entries(AE_LABELS).map(([key, v]) => ({ label: tr(v.label), value: data.absencesEnseignants.parStatut[key] || 0, color: v.color }))}
                  centerValue={data.kpis.absencesEnseignants}
                  centerLabel={tr('absences')}
                />
                <Typography color="text.secondary" sx={{ fontSize: '0.85rem', mt: 1 }}>
                  {data.absencesEnseignants.aRattraper} {tr('séance(s) à rattraper (absence confirmée sans remplaçant).')}
                </Typography>
                {data.absencesEnseignants.parMatiere.length > 0 && (
                  <Box sx={{ mt: 2 }}>
                    <Typography sx={{ fontWeight: 600, fontSize: '0.88rem', mb: 1 }}>{tr('Par matière')}</Typography>
                    <HorizontalBarChart
                      data={data.absencesEnseignants.parMatiere.slice(0, 5).map((m) => ({ label: m.intitule, value: m.total, color: chartPalette.azure }))}
                    />
                  </Box>
                )}
                {data.absencesEnseignants.parEnseignant.length > 0 && (
                  <Box sx={{ mt: 2 }}>
                    <HorizontalBarChart
                      data={data.absencesEnseignants.parEnseignant.slice(0, 5).map((t) => ({
                        label: t.nom,
                        value: t.total,
                        color: t.injustifiees ? chartPalette.red : chartPalette.navy,
                        hint: `${t.nom} : ${t.total} ${tr('absence(s)')}, ${t.injustifiees} ${tr('non justifiée(s)')}`,
                      }))}
                    />
                  </Box>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardContent>
                <ChartHeader
                  title={tr('Occupation des salles attribuées')}
                  subtitle={tr('Créneaux occupés / créneaux de la grille sur la semaine type (même calcul que l’édition D-04).')}
                  action={<Button component={RouterLink} to="/editions" size="small">{tr('Plan d’une salle')}</Button>}
                />
                <HorizontalBarChart
                  data={data.occupationSalles.slice(0, 10).map((r) => ({
                    label: `${r.salle} (${r.occupes}/${r.total})`,
                    value: Math.round(r.taux * 100),
                    color: r.taux > 0.8 ? chartPalette.red : r.taux > 0.5 ? chartPalette.amber : chartPalette.green,
                    hint: `${r.salle} : ${r.occupes} ${tr('créneaux occupés sur')} ${r.total} (${pct(r.taux)})`,
                  }))}
                  unit=" %"
                  max={100}
                />
              </CardContent>
            </Card>
          </Box>

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '1fr 1fr' }, gap: 2, mb: 2 }}>
            <Card>
              <CardContent>
                <ChartHeader title={tr('Assiduité par groupe')} subtitle={tr('Groupes les moins assidus en premier ; nombre d’étudiants au-delà du seuil.')} />
                <HorizontalBarChart
                  data={data.parGroupe.slice(0, 10).map((g) => ({
                    label: `${g.libelle}${g.alertes ? ` — ${g.alertes} ${tr('alerte(s)')}` : ''}`,
                    value: Math.round(g.tauxPresence * 1000) / 10,
                    color: g.alertes ? chartPalette.red : g.tauxPresence < 0.95 ? chartPalette.amber : chartPalette.green,
                    hint: `${g.libelle} : ${pct(g.tauxPresence)} ${tr('de présence')}, ${g.alertes} ${tr('étudiant(s) au-delà du seuil')}`,
                  }))}
                  unit=" %"
                  max={100}
                />
              </CardContent>
            </Card>
            <Card>
              <CardContent>
                <ChartHeader
                  title={tr('Charges et vœux')}
                  subtitle={tr('Taux de soumission des fiches, couverture des besoins, sous-charges et surcharges.')}
                  action={<Button component={RouterLink} to="/voeux" size="small">{tr('Ouvrir')}</Button>}
                />
                {!data.voeux.length ? (
                  <Typography color="text.secondary">{tr('Aucune campagne de vœux.')}</Typography>
                ) : (
                  <Stack spacing={2}>
                    {data.voeux.map((v) => (
                      <Box key={v.departement}>
                        <Typography sx={{ fontWeight: 600, fontSize: '0.9rem' }}>{multiDept ? shortDept(v.departement) : v.titre}</Typography>
                        <HorizontalBarChart
                          data={[
                            { label: `${tr('Fiches soumises')} (${v.soumis}/${v.attendus})`, value: Math.round((v.attendus ? v.soumis / v.attendus : 0) * 100), color: chartPalette.navy },
                            { label: tr('Besoins couverts'), value: Math.round(v.couverture * 100), color: v.couverture < 1 ? chartPalette.amber : chartPalette.green },
                          ]}
                          unit=" %"
                          max={100}
                        />
                        <Typography color="text.secondary" sx={{ fontSize: '0.82rem', mt: 0.75 }}>
                          {v.surcharges} {tr('en surcharge')} · {v.sousCharges} {tr('en sous-charge')}
                        </Typography>
                      </Box>
                    ))}
                  </Stack>
                )}
              </CardContent>
            </Card>
          </Box>

          <Card>
            <CardContent>
              <ChartHeader
                title={tr('Prochains EMD')}
                subtitle={`${data.kpis.emdPublies} ${tr('épreuve(s) publiée(s)')}`}
                action={<Button component={RouterLink} to="/emd" size="small">{tr('Planning complet')}</Button>}
              />
              {!data.prochainsEmd.length ? (
                <Typography color="text.secondary">{tr('Aucun EMD à venir.')}</Typography>
              ) : (
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', lg: 'repeat(3, 1fr)' }, gap: 1.5 }}>
                  {data.prochainsEmd.map((e) => (
                    <Box key={e.id} sx={{ border: 1, borderColor: 'divider', borderRadius: 1, p: 1.5 }}>
                      <Typography sx={{ fontWeight: 600 }}>{e.moduleIntitule}</Typography>
                      <Typography color="text.secondary" sx={{ fontSize: '0.85rem' }}>
                        {new Date(`${e.jour}T12:00:00`).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })} · {e.creneau.debut}–{e.creneau.fin}
                      </Typography>
                      <Typography sx={{ fontSize: '0.85rem', mt: 0.5 }}>{e.sectionLabel} — {e.salles.join(', ')}</Typography>
                    </Box>
                  ))}
                </Box>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </>
  );
}
