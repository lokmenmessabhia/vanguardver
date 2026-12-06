import { useState, type FormEvent } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import type { DemoAccount, Role } from '../../shared/types';
import { DEMO_ACCOUNTS } from '../constants';
import { useAuth } from '../auth/AuthProvider';
import { brand, fonts } from '../theme';
import { BrandLogo } from '../components/Brand';
import { useI18n, type Lang } from '../i18n';

const ROLE_LABEL: Record<string, string> = {
  A1: 'Étudiant',
  A2: 'Enseignant',
  A3: 'ATS',
  N1: 'Chef de département',
  N2: 'Doyen',
  N3: 'Rectorat',
};

const ROLE_ACCENT: Record<Role, string> = {
  A1: brand.azure,
  A2: brand.navy,
  A3: brand.muted,
  N1: brand.red,
  N2: brand.green,
  N3: brand.navyMid,
};

const FEATURES = [
  {
    title: 'Emploi du temps',
    text: 'Création et publication par le chef de département, contrôle des conflits enseignant, salle et groupe.',
  },
  {
    title: 'Présences et assiduité',
    text: 'Appel web ou QR validé par l’enseignant, justificatifs et seuils d’absence par module.',
  },
  {
    title: 'Ressources pédagogiques',
    text: 'Dépôt versionné, arborescence par spécialité et accès contrôlé par groupe.',
  },
];

export function LoginPage() {
  const { signIn, error: authError } = useAuth();
  const { lang, setLang, t, tr } = useI18n();
  const [email, setEmail] = useState(DEMO_ACCOUNTS[0].email);
  const [password, setPassword] = useState(DEMO_ACCOUNTS[0].password);
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function login(account: Pick<DemoAccount, 'email' | 'password'>) {
    setError(null);
    setSubmitting(account.email);
    try {
      await signIn(account.email, account.password);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr('Connexion impossible. Vérifiez que Supabase et le seed sont configurés.'),
      );
    } finally {
      setSubmitting(null);
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    await login({ email, password });
  }

  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'grid',
        gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1.04fr) minmax(0, 0.96fr)' },
        backgroundColor: '#FFFFFF',
      }}
    >
      {/* Institutional panel */}
      <Box
        sx={{
          color: '#fff',
          backgroundColor: brand.navyDeep,
          px: { xs: 3, sm: 5, lg: 7 },
          py: { xs: 4, sm: 5, lg: 6 },
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          gap: { xs: 4, lg: 6 },
          minHeight: { xs: 'auto', lg: '100vh' },
        }}
      >
        <BrandLogo inverted size={48} />

        <Box sx={{ maxWidth: 560 }}>
          <Typography variant="overline" sx={{ display: 'block', color: alpha('#fff', 0.55) }}>
            UBMA · UNISOL
          </Typography>
          <Typography
            sx={{
              fontFamily: fonts.display,
              fontWeight: 600,
              letterSpacing: '-0.015em',
              lineHeight: 1.15,
              fontSize: { xs: '1.9rem', sm: '2.3rem', lg: '2.6rem' },
              mt: 0.5,
            }}
          >
            R2 Pédagogie
          </Typography>
          <Typography
            sx={{
              mt: 1.5,
              color: alpha('#fff', 0.68),
              fontSize: { xs: '0.95rem', lg: '1rem' },
              maxWidth: 480,
              lineHeight: 1.65,
            }}
          >
            {tr('Emploi du temps, présences, justificatifs et ressources du module R2.')}
          </Typography>

          <Box
            component="ul"
            sx={{
              mt: 3.5,
              p: 0,
              m: 0,
              listStyle: 'none',
              borderTop: `1px solid ${alpha('#fff', 0.14)}`,
              display: { xs: 'none', sm: 'block' },
            }}
          >
            {FEATURES.map((feature) => (
              <Box
                component="li"
                key={feature.title}
                sx={{ py: 1.5, borderBottom: `1px solid ${alpha('#fff', 0.14)}` }}
              >
                <Typography sx={{ fontWeight: 600, fontSize: '0.88rem', lineHeight: 1.3 }}>
                  {tr(feature.title)}
                </Typography>
                <Typography variant="body2" sx={{ color: alpha('#fff', 0.58), mt: 0.25 }}>
                  {tr(feature.text)}
                </Typography>
              </Box>
            ))}
          </Box>
        </Box>

        <Typography variant="caption" sx={{ color: alpha('#fff', 0.45) }}>
          © 2026 UBMA · UNISOL. {tr('Les notes restent exclusivement dans PROGRES.')}
        </Typography>
      </Box>

      {/* Access panel */}
      <Box
        sx={{
          backgroundColor: '#FFFFFF',
          px: { xs: 2.5, sm: 4, lg: 5 },
          py: { xs: 4, sm: 5, lg: 6 },
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          overflowY: 'auto',
        }}
      >
        <Box sx={{ maxWidth: 560, mx: 'auto', width: '100%' }}>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={lang}
            onChange={(_event, next: Lang | null) => next && setLang(next)}
            aria-label={tr('Langue')}
            sx={{ mb: 2 }}
          >
            <ToggleButton value="fr">FR</ToggleButton>
            <ToggleButton value="en">EN</ToggleButton>
            <ToggleButton value="ar">AR</ToggleButton>
          </ToggleButtonGroup>
          <Typography variant="overline" color="text.secondary">
            {tr('Connexion sécurisée · Supabase Auth')}
          </Typography>
          <Typography variant="h1" sx={{ mt: 0.5, fontSize: { xs: '1.6rem', sm: '1.85rem' } }}>
            {t.login}
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 0.75 }}>
            {tr('Utilisez votre compte institutionnel ou un compte de démonstration.')}
          </Typography>

          <Card sx={{ mt: 3 }}>
            <CardContent sx={{ p: { xs: 2.25, sm: 3 } }}>
              <Stack component="form" spacing={2} onSubmit={onSubmit}>
                <TextField
                  label={t.email}
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  fullWidth
                  autoComplete="username"
                />
                <TextField
                  label={t.password}
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  fullWidth
                  autoComplete="current-password"
                />
                {(error || authError) && <Alert severity="error">{error || authError}</Alert>}
                <Button
                  type="submit"
                  variant="contained"
                  color="secondary"
                  size="large"
                  disabled={Boolean(submitting)}
                  sx={{ py: 1.1 }}
                >
                  {submitting ? tr('Connexion…') : t.signIn}
                </Button>
              </Stack>
            </CardContent>
          </Card>

          <Divider sx={{ my: 3 }}>
            <Typography variant="caption" color="text.secondary" sx={{ px: 1, fontWeight: 600, letterSpacing: '0.05em' }}>
              {tr('COMPTES DE DÉMONSTRATION')}
            </Typography>
          </Divider>

          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' },
              gap: 1.5,
            }}
          >
            {DEMO_ACCOUNTS.map((account) => {
              const accent = ROLE_ACCENT[account.role];
              const active = submitting === account.email;
              return (
                <Card
                  key={account.email}
                  sx={{
                    height: '100%',
                    borderColor: active ? accent : undefined,
                  }}
                >
                  <CardActionArea
                    onClick={() => void login(account)}
                    disabled={Boolean(submitting)}
                    sx={{ height: '100%', alignItems: 'stretch', borderRadius: '8px' }}
                  >
                    <CardContent sx={{ p: 1.75 }}>
                      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
                        <Box sx={{ minWidth: 0 }}>
                          <Typography sx={{ fontWeight: 600, fontSize: '0.86rem', lineHeight: 1.3 }}>
                            {tr(account.label)}
                          </Typography>
                          <Typography
                            variant="caption"
                            color="text.secondary"
                            sx={{ display: 'block', lineHeight: 1.3 }}
                            noWrap
                          >
                            {account.email}
                          </Typography>
                        </Box>
                        <Chip
                          label={tr(ROLE_LABEL[account.role])}
                          size="small"
                          variant="outlined"
                          sx={{
                            height: 22,
                            fontSize: '0.68rem',
                            color: accent,
                            borderColor: alpha(accent, 0.4),
                            flexShrink: 0,
                          }}
                        />
                      </Stack>
                      <Typography
                        variant="body2"
                        color="text.secondary"
                        sx={{ mt: 1, fontSize: '0.78rem', lineHeight: 1.45 }}
                      >
                        {tr(account.description)}
                      </Typography>
                    </CardContent>
                  </CardActionArea>
                </Card>
              );
            })}
          </Box>

          <Alert severity="info" sx={{ mt: 3 }}>
            {tr('Mot de passe des comptes de démonstration :')} <strong>Demo123!</strong> — {tr('ce prototype ne permet aucune saisie de notes, les résultats restent sur PROGRES.')}
          </Alert>
        </Box>
      </Box>
    </Box>
  );
}
