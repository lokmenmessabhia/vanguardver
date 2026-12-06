import { useCallback, useEffect, useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import DeleteIcon from '@mui/icons-material/Delete';
import type { Cv, Memoire, MemoireStatut, Publication, Role } from '../../shared/types';
import { apiFetch } from '../api';
import { useAuth } from '../auth/AuthProvider';
import { PageHeader } from '../components/PageHeader';
import { ChartHeader, HorizontalBarChart, chartPalette } from '../components/charts';
import { useI18n } from '../i18n';

type Feedback = { message: string; severity: 'success' | 'error' } | null;

const MEMOIRE_STATUTS: MemoireStatut[] = ['sujet_propense', 'sujet_valide', 'redaction', 'presoutenance', 'depot'];
const MEMOIRE_LABELS: Record<MemoireStatut, string> = {
  sujet_propense: 'Sujet proposé',
  sujet_valide: 'Sujet validé',
  redaction: 'Rédaction',
  presoutenance: 'Pré-soutenance',
  depot: 'Dépôt',
};
const PUBLICATION_ROLES: Role[] = ['A1', 'A2', 'N1', 'N2', 'N3'];

/** CV académique, publications (ORCID) et suivi des mémoires — sortis du tableau de bord. */
export function AcademicProfilePage() {
  const { role, user } = useAuth();
  const { tr } = useI18n();
  const isTeacher = role === 'A2';
  const seesPublications = Boolean(role && PUBLICATION_ROLES.includes(role));

  const [loading, setLoading] = useState(true);
  const [cvGrade, setCvGrade] = useState('');
  const [cvFormation, setCvFormation] = useState('');
  const [cvEnseignement, setCvEnseignement] = useState('');
  const [cvRecherche, setCvRecherche] = useState('');
  const [cvEncadrements, setCvEncadrements] = useState('');
  const [cvSaving, setCvSaving] = useState(false);
  const [cvFeedback, setCvFeedback] = useState<Feedback>(null);
  const [memoires, setMemoires] = useState<Memoire[]>([]);
  const [memoireFeedback, setMemoireFeedback] = useState<Feedback>(null);
  const [publications, setPublications] = useState<Publication[]>([]);
  const [orcid, setOrcid] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [pubFeedback, setPubFeedback] = useState<Feedback>(null);

  const load = useCallback(async () => {
    if (!role || !user) return;
    setLoading(true);
    const tasks: Promise<unknown>[] = [];
    if (isTeacher) {
      tasks.push(
        apiFetch<Cv[]>('/cvs').then((data) => {
          const own = data.find((item) => item.userId === user.uid);
          if (own) {
            setCvGrade(own.grade);
            setCvFormation(own.formation);
            setCvEnseignement(own.enseignement);
            setCvRecherche(own.recherche);
            setCvEncadrements(own.encadrements);
          }
        }),
        apiFetch<Memoire[]>('/memoires').then(setMemoires),
      );
    }
    if (seesPublications) tasks.push(apiFetch<Publication[]>('/publications').then(setPublications));
    await Promise.allSettled(tasks);
    setLoading(false);
  }, [role, user, isTeacher, seesPublications]);

  useEffect(() => {
    void load();
  }, [load]);

  const saveCv = useCallback(async () => {
    if (!user?.uid) return;
    setCvSaving(true);
    setCvFeedback(null);
    try {
      await apiFetch<Cv>('/cvs', {
        method: 'POST',
        body: JSON.stringify({
          userId: user.uid,
          grade: cvGrade,
          formation: cvFormation,
          enseignement: cvEnseignement,
          recherche: cvRecherche,
          encadrements: cvEncadrements,
        }),
      });
      setCvFeedback({ message: tr('CV enregistré.'), severity: 'success' });
    } catch (err) {
      setCvFeedback({ message: err instanceof Error ? err.message : tr('Erreur.'), severity: 'error' });
    } finally {
      setCvSaving(false);
    }
  }, [user?.uid, cvGrade, cvFormation, cvEnseignement, cvRecherche, cvEncadrements, tr]);

  const advanceMemoire = useCallback(
    async (memoire: Memoire) => {
      const next = MEMOIRE_STATUTS[MEMOIRE_STATUTS.indexOf(memoire.statut) + 1];
      if (!next) return;
      try {
        const updated = await apiFetch<Memoire>(`/memoires/${memoire.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ statut: next }),
        });
        setMemoires((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        setMemoireFeedback({
          message: `${tr('Jalon avancé')} : ${tr(MEMOIRE_LABELS[updated.statut])}`,
          severity: 'success',
        });
      } catch (err) {
        setMemoireFeedback({ message: err instanceof Error ? err.message : tr('Erreur.'), severity: 'error' });
      }
    },
    [tr],
  );

  const importOrcid = useCallback(async () => {
    if (!orcid) return;
    setPublishing(true);
    setPubFeedback(null);
    try {
      const result = await apiFetch<{ imported: number; duplicates: number; total: number }>('/publications/orcid', {
        method: 'POST',
        body: JSON.stringify({ orcid }),
      });
      setPubFeedback({
        message: `${tr('Import ORCID terminé')} : ${result.imported} ${tr('ajoutée(s)')}, ${result.duplicates} ${tr('doublon(s) sur')} ${result.total} ${tr('publication(s).')}`,
        severity: 'success',
      });
      setPublications(await apiFetch<Publication[]>('/publications'));
    } catch (err) {
      setPubFeedback({ message: err instanceof Error ? err.message : tr('Erreur.'), severity: 'error' });
    } finally {
      setPublishing(false);
    }
  }, [orcid, tr]);

  const deletePublication = useCallback(
    async (id: string) => {
      try {
        await apiFetch(`/publications/${id}`, { method: 'DELETE' });
        setPublications((prev) => prev.filter((pub) => pub.id !== id));
        setPubFeedback({ message: tr('Publication supprimée.'), severity: 'success' });
      } catch (err) {
        setPubFeedback({ message: err instanceof Error ? err.message : tr('Erreur.'), severity: 'error' });
      }
    },
    [tr],
  );

  const memoireSegments = useMemo(() => {
    const colors = [chartPalette.navy, chartPalette.azure, chartPalette.green, chartPalette.amber, chartPalette.red];
    return MEMOIRE_STATUTS.map((statut, index) => ({
      label: tr(MEMOIRE_LABELS[statut]),
      value: memoires.filter((memoire) => memoire.statut === statut).length,
      color: colors[index % colors.length],
    }));
  }, [memoires, tr]);

  return (
    <>
      <PageHeader
        title="Mon profil académique"
        subtitle={
          isTeacher
            ? 'CV académique, publications et encadrement des mémoires.'
            : 'Publications académiques visibles dans votre périmètre.'
        }
      />

      {!seesPublications && !isTeacher && (
        <Alert severity="info">{tr('Aucun élément de profil académique pour votre rôle.')}</Alert>
      )}

      {loading && (seesPublications || isTeacher) && (
        <Stack spacing={2} aria-busy="true">
          <Skeleton variant="rounded" height={220} />
          <Skeleton variant="rounded" height={140} />
        </Stack>
      )}

      {!loading && isTeacher && (
        <Box component="section" sx={{ mb: 4 }} aria-labelledby="cv-title">
          <Typography id="cv-title" variant="h2" sx={{ mb: 1.5 }}>
            {tr('Mon CV académique')}
          </Typography>
          {cvFeedback && (
            <Alert severity={cvFeedback.severity} sx={{ mb: 2 }} role="status">
              {cvFeedback.message}
            </Alert>
          )}
          <Card>
            <CardContent>
              <Stack spacing={2}>
                <Typography variant="subtitle1">{tr('CV académique — export institutionnel (B-04)')}</Typography>
                <TextField label={tr('Grade / HDR')} value={cvGrade} onChange={(e) => setCvGrade(e.target.value)} />
                <TextField label={tr('Formation')} value={cvFormation} onChange={(e) => setCvFormation(e.target.value)} />
                <TextField label={tr('Enseignement')} multiline minRows={2} value={cvEnseignement} onChange={(e) => setCvEnseignement(e.target.value)} />
                <TextField label={tr('Recherche')} multiline minRows={2} value={cvRecherche} onChange={(e) => setCvRecherche(e.target.value)} />
                <TextField label={tr('Encadrements')} multiline minRows={2} value={cvEncadrements} onChange={(e) => setCvEncadrements(e.target.value)} />
                <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap className="no-print">
                  <Button variant="contained" onClick={() => void saveCv()} disabled={cvSaving}>
                    {tr('Enregistrer')}
                  </Button>
                  <Button variant="outlined" onClick={() => window.print()}>
                    {tr('Exporter PDF')}
                  </Button>
                </Stack>
              </Stack>
            </CardContent>
          </Card>
        </Box>
      )}

      {!loading && seesPublications && (
        <Box component="section" sx={{ mb: 4 }} aria-labelledby="pub-title">
          <Typography id="pub-title" variant="h2" sx={{ mb: 1.5 }}>
            {tr('Publications')}
          </Typography>
          {isTeacher && pubFeedback && (
            <Alert severity={pubFeedback.severity} sx={{ mb: 2 }} role="status">
              {pubFeedback.message}
            </Alert>
          )}
          <Card>
            <CardContent>
              {isTeacher && (
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }} sx={{ mb: 2 }}>
                  <TextField
                    label={tr('Identifiant ORCID (ex : 0000-0002-1825-0097)')}
                    value={orcid}
                    onChange={(e) => setOrcid(e.target.value)}
                    sx={{ flex: 1 }}
                  />
                  <Button variant="contained" onClick={() => void importOrcid()} disabled={publishing || !orcid}>
                    {tr('Importer via ORCID')}
                  </Button>
                </Stack>
              )}
              {publications.length === 0 ? (
                <Alert severity="info">
                  {tr(isTeacher ? 'Aucune publication importée.' : 'Aucune publication disponible.')}
                </Alert>
              ) : (
                <Stack spacing={1}>
                  {publications.map((pub) => (
                    <Box
                      key={pub.id}
                      sx={{
                        borderBottom: '1px solid',
                        borderColor: 'divider',
                        pb: 1,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: 1,
                      }}
                    >
                      <Box sx={{ flex: 1, minWidth: 200 }}>
                        <Typography variant="body1">{pub.titre}</Typography>
                        <Typography variant="body2" color="text.secondary">
                          {pub.auteurs.join(', ')}
                          {pub.doi ? ` — DOI : ${pub.doi}` : ''}
                        </Typography>
                      </Box>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Chip
                          label={tr(pub.statut === 'doublon' ? 'Doublon' : 'Importée')}
                          size="small"
                          color={pub.statut === 'doublon' ? 'default' : 'success'}
                        />
                        {isTeacher && (
                          <Button
                            size="small"
                            variant="outlined"
                            color="error"
                            onClick={() => void deletePublication(pub.id)}
                            startIcon={<DeleteIcon />}
                            aria-label={`${tr('Supprimer')} — ${pub.titre}`}
                          >
                            {tr('Supprimer')}
                          </Button>
                        )}
                      </Stack>
                    </Box>
                  ))}
                </Stack>
              )}
            </CardContent>
          </Card>
        </Box>
      )}

      {!loading && isTeacher && (
        <Box component="section" sx={{ mb: 4 }} aria-labelledby="memoire-title">
          <Typography id="memoire-title" variant="h2" sx={{ mb: 1.5 }}>
            {tr('Suivi des mémoires')}
          </Typography>
          {memoireFeedback && (
            <Alert severity={memoireFeedback.severity} sx={{ mb: 2 }} role="status">
              {memoireFeedback.message}
            </Alert>
          )}
          {memoires.length === 0 ? (
            <Alert severity="info">{tr('Aucun mémoire encadré pour le moment.')}</Alert>
          ) : (
            <Stack spacing={2}>
              <Card>
                <CardContent>
                  <ChartHeader
                    title={tr('Avancement des mémoires')}
                    subtitle={tr('Répartition des mémoires par jalon du parcours.')}
                  />
                  <HorizontalBarChart data={memoireSegments} />
                </CardContent>
              </Card>
              {memoires.map((memoire) => {
                const last = MEMOIRE_STATUTS.indexOf(memoire.statut) === MEMOIRE_STATUTS.length - 1;
                return (
                  <Card key={memoire.id}>
                    <CardContent>
                      <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={2} flexWrap="wrap" useFlexGap>
                        <Box sx={{ minWidth: 0 }}>
                          <Typography variant="h3">{memoire.sujet || memoire.moduleId || memoire.id}</Typography>
                          <Typography variant="body2" color="text.secondary">
                            {tr('Étudiant')} : {memoire.etudiantId}
                          </Typography>
                        </Box>
                        <Stack direction="row" spacing={1} alignItems="center">
                          <Chip label={tr(MEMOIRE_LABELS[memoire.statut] || memoire.statut)} color="primary" size="small" />
                          <Button size="small" variant="contained" disabled={last} onClick={() => void advanceMemoire(memoire)}>
                            {tr('Avancer le jalon')}
                          </Button>
                        </Stack>
                      </Stack>
                    </CardContent>
                  </Card>
                );
              })}
            </Stack>
          )}
        </Box>
      )}
    </>
  );
}
