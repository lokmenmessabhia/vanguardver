import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Container from '@mui/material/Container';
import Divider from '@mui/material/Divider';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import HourglassTopIcon from '@mui/icons-material/HourglassTop';
import QrCodeScannerIcon from '@mui/icons-material/QrCodeScanner';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import type { Presence, Session } from '../../shared/types';
import { apiFetch } from '../api';
import { useAuth } from '../auth/AuthProvider';
import { BrandLogo } from '../components/Brand';
import { mapPresenceRow, supabase } from '../supabase';
import { formatLongDate } from '../utils/date';
import { useI18n } from '../i18n';

type ScanState = 'saisie' | 'envoi' | 'en_attente' | 'validee' | 'refusee' | 'erreur';

interface ScanResult {
  presence: Presence;
  session: Session;
  duplicate: boolean;
}

export function ScanPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const { role, user, profile } = useAuth();
  const { tr } = useI18n();
  const [state, setState] = useState<ScanState>('saisie');
  const [result, setResult] = useState<ScanResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!result) return;
    let active = true;
    const presenceId = result.presence.id;

    const applyPresence = (presence: Presence) => {
      if (!active) return;
      if (presence.validation === 'validee') setState('validee');
      if (presence.validation === 'refusee') setState('refusee');
      if (presence.validation === 'en_attente') setState('en_attente');
    };

    supabase
      .from('presences')
      .select('*')
      .eq('id', presenceId)
      .maybeSingle()
      .then(({ data }) => {
        if (data) applyPresence(mapPresenceRow(data));
      });

    const channel = supabase
      .channel(`presence:${presenceId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'presences',
          filter: `id=eq.${presenceId}`,
        },
        (payload) => {
          if (payload.eventType === 'DELETE') return;
          applyPresence(mapPresenceRow(payload.new as Record<string, unknown>));
        },
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [result]);

  async function submit() {
    setError(null);
    if (!token) {
      setError('Lien de scan incomplet. Scannez à nouveau le QR affiché par l’enseignant.');
      setState('erreur');
      return;
    }
    setState('envoi');
    try {
      const data = await apiFetch<ScanResult>('/qr/scan', {
        method: 'POST',
        body: JSON.stringify({ token }),
      });
      setResult(data);
      setState(data.presence.validation === 'validee' ? 'validee' : 'en_attente');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Scan impossible.');
      setState('erreur');
    }
  }

  if (role && role !== 'A1') {
    return (
      <Container maxWidth="sm" sx={{ py: 6 }}>
        <Alert severity="warning">
          {tr('La page de scan est réservée aux étudiants. Votre profil connecté est')} {role}.
        </Alert>
      </Container>
    );
  }

  const session = result?.session;
  const pending = state === 'en_attente';
  const validated = state === 'validee';
  const refused = state === 'refusee';

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default', py: { xs: 3, md: 7 } }}>
      <Container maxWidth="sm">
        <Stack spacing={2.5}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <BrandLogo size={48} />
          </Stack>

          <Card>
            <CardContent>
              <Stack spacing={2}>
                <Stack direction="row" spacing={1} alignItems="center">
                  <QrCodeScannerIcon color="primary" />
                  <Typography variant="h3">{tr('Demande de présence')}</Typography>
                </Stack>
                <Typography color="text.secondary">
                  {profile?.nom ? `${tr('Bonjour')} ${profile.nom}. ` : ''}
                  {tr('Votre identité est lue depuis votre compte Supabase. Aucun nom n’est saisi dans cette page.')}
                </Typography>
                {session && (
                  <Box sx={{ p: 2, borderRadius: 2, bgcolor: 'background.default' }}>
                    <Typography fontWeight={700}>{session.moduleIntitule}</Typography>
                    <Typography variant="body2" color="text.secondary">
                      {session.groupeLibelle} · {formatLongDate(session.jour)} ·{' '}
                      {session.creneau.debut}–{session.creneau.fin}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      {session.enseignantNom} · {session.salleLibelle}
                    </Typography>
                    <Chip label={tr('Validation par l’enseignant')} size="small" sx={{ mt: 1 }} />
                  </Box>
                )}

                {state === 'saisie' && (
                  <>
                    <Alert severity="info">
                      {tr('Le QR est valable quelques instants et seulement autour du créneau de la séance. Vous devez être connecté avec votre propre compte et appartenir au groupe exact de la séance.')}
                    </Alert>
                    <Button
                      variant="contained"
                      size="large"
                      onClick={() => void submit()}
                      startIcon={<QrCodeScannerIcon />}
                    >
                      {tr('Envoyer ma présence')}
                    </Button>
                  </>
                )}

                {state === 'envoi' && (
                  <Stack direction="row" spacing={2} alignItems="center">
                    <CircularProgress size={24} />
                    <Typography>{tr('Envoi de la demande…')}</Typography>
                  </Stack>
                )}

                {pending && (
                  <Alert severity="warning" icon={<HourglassTopIcon />}>
                    {tr('Demande envoyée. Elle attend la validation de l’enseignant. Vous pouvez fermer cette page : la validation apparaîtra aussi dans vos notifications.')}
                  </Alert>
                )}

                {validated && (
                  <Alert severity="success" icon={<CheckCircleIcon />}>
                    {tr('Présence validée par l’enseignant. Elle est maintenant enregistrée dans votre suivi d’assiduité.')}
                  </Alert>
                )}

                {refused && (
                  <Alert severity="error" icon={<ErrorOutlineIcon />}>
                    {tr('L’enseignant n’a pas validé cette présence. Contactez votre département si vous pensez qu’il s’agit d’une erreur.')}
                  </Alert>
                )}

                {state === 'erreur' && (
                  <>
                    <Alert severity="error">{error || 'Scan impossible.'}</Alert>
                    <Button variant="outlined" onClick={() => setState('saisie')}>
                      {tr('Réessayer')}
                    </Button>
                  </>
                )}

                <Divider />
                <Typography variant="caption" color="text.secondary">
                  {tr('Un QR partagé ne crée pas de présence pour un autre étudiant : le serveur utilise uniquement le jeton Supabase du compte connecté et l’enseignant doit valider chaque demande.')}
                </Typography>
              </Stack>
            </CardContent>
          </Card>

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
            <Button component={RouterLink} to="/mes-absences" variant="text">
              {tr('Mes absences')}
            </Button>
            <Button component={RouterLink} to="/" variant="text">
              {tr('Tableau de bord')}
            </Button>
          </Stack>
        </Stack>
      </Container>
    </Box>
  );
}
