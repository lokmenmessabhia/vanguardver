import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Snackbar from '@mui/material/Snackbar';
import Typography from '@mui/material/Typography';
import NotificationsActiveIcon from '@mui/icons-material/NotificationsActive';
import {
  browserNotifState,
  disableBrowserNotifications,
  enableBrowserNotifications,
  isPushActive,
  onBrowserNotifChange,
  sendTestNotification,
  type BrowserNotifState,
} from '../push';
import { useI18n } from '../i18n';

export function useBrowserNotifState(): { state: BrowserNotifState; push: boolean } {
  const [state, setState] = useState(browserNotifState());
  const [push, setPush] = useState(isPushActive());
  useEffect(
    () =>
      onBrowserNotifChange(() => {
        setState(browserNotifState());
        setPush(isPushActive());
      }),
    [],
  );
  return { state, push };
}

/** Bloc affiché en tête du menu des notifications : activer, tester ou expliquer un blocage. */
export function BrowserNotifSettings() {
  const { tr } = useI18n();
  const { state, push } = useBrowserNotifState();
  const [busy, setBusy] = useState(false);

  if (state === 'unsupported') return null;
  if (state === 'insecure') {
    return (
      <Alert severity="info" sx={{ m: 1.5, fontSize: '0.82rem' }}>
        {tr('Les notifications du navigateur nécessitent une connexion sécurisée (HTTPS) ou localhost.')}
      </Alert>
    );
  }
  if (state === 'denied') {
    return (
      <Alert severity="warning" sx={{ m: 1.5, fontSize: '0.82rem' }}>
        {tr('Notifications bloquées par le navigateur. Autorisez-les dans les réglages du site (icône du cadenas dans la barre d’adresse).')}
      </Alert>
    );
  }
  if (state === 'granted') {
    return (
      <Box sx={{ px: 2, py: 1, display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <Typography sx={{ fontSize: '0.82rem', flex: 1, minWidth: 160 }} color="text.secondary">
          {tr(push ? 'Alertes du navigateur activées, même onglet fermé.' : 'Alertes du navigateur activées quand l’onglet est ouvert.')}
        </Typography>
        <Button size="small" disabled={busy} onClick={() => { setBusy(true); void sendTestNotification().finally(() => setBusy(false)); }}>
          {tr('Tester')}
        </Button>
        {push && (
          <Button size="small" color="inherit" disabled={busy} onClick={() => { setBusy(true); void disableBrowserNotifications().finally(() => setBusy(false)); }}>
            {tr('Désactiver')}
          </Button>
        )}
      </Box>
    );
  }
  return (
    <Box sx={{ m: 1.5, p: 1.5, borderRadius: 1, bgcolor: 'action.hover' }}>
      <Typography sx={{ fontSize: '0.86rem', fontWeight: 600 }}>{tr('Recevoir les alertes sur cet appareil')}</Typography>
      <Typography sx={{ fontSize: '0.8rem', mt: 0.25, mb: 1 }} color="text.secondary">
        {tr('Une fenêtre s’affiche même si vous êtes sur un autre onglet ou si R2 Pédagogie est fermé.')}
      </Typography>
      <Button size="small" variant="contained" startIcon={<NotificationsActiveIcon />} disabled={busy} onClick={() => { setBusy(true); void enableBrowserNotifications().finally(() => setBusy(false)); }}>
        {tr('Activer les notifications')}
      </Button>
    </Box>
  );
}

const DISMISS_KEY = 'r2-notif-prompt-dismissed';

/** Invitation unique, en bas de l'écran, à activer les notifications du navigateur. */
export function BrowserNotifPrompt() {
  const { tr } = useI18n();
  const { state } = useBrowserNotifState();
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setReady(true), 2500);
    return () => window.clearTimeout(t);
  }, []);

  const close = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // stockage indisponible : l'invitation reviendra à la prochaine visite
    }
  };

  return (
    <Snackbar
      open={ready && !dismissed && state === 'default'}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      sx={{ bottom: { xs: 'calc(80px + env(safe-area-inset-bottom))', sm: 24 } }}
    >
      <Alert
        severity="info"
        icon={<NotificationsActiveIcon />}
        sx={{ alignItems: 'center', boxShadow: 3 }}
        action={
          <Box sx={{ display: 'flex', gap: 0.5 }}>
            <Button color="inherit" size="small" onClick={close}>{tr('Plus tard')}</Button>
            <Button variant="contained" size="small" onClick={() => void enableBrowserNotifications().finally(close)}>{tr('Activer')}</Button>
          </Box>
        }
      >
        {tr('Être prévenu même quand l’onglet est fermé ?')}
      </Alert>
    </Snackbar>
  );
}
