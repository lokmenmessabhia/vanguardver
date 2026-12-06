import { useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import FormControlLabel from '@mui/material/FormControlLabel';
import Switch from '@mui/material/Switch';
import Typography from '@mui/material/Typography';
import { apiFetch } from '../api';
import { useI18n } from '../i18n';
import { setBrowserChannelEnabled } from '../push';

interface Preferences {
  email: boolean;
  push: boolean;
}

/** N-04 : l'utilisateur choisit ses canaux. L'application reste toujours notifiée. */
export function NotificationChannels() {
  const { tr } = useI18n();
  const [prefs, setPrefs] = useState<Preferences | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<Preferences>('/notifications/preferences')
      .then((p) => {
        setPrefs(p);
        setBrowserChannelEnabled(p.push);
      })
      .catch(() => setPrefs(null));
  }, []);

  async function update(change: Partial<Preferences>) {
    if (!prefs) return;
    const next = { ...prefs, ...change };
    setPrefs(next);
    setSaving(true);
    setError(null);
    try {
      const saved = await apiFetch<Preferences>('/notifications/preferences', { method: 'PUT', body: JSON.stringify(next) });
      setPrefs(saved);
      setBrowserChannelEnabled(saved.push);
    } catch (err) {
      setPrefs(prefs);
      setError(err instanceof Error ? err.message : tr('Enregistrement impossible.'));
    } finally {
      setSaving(false);
    }
  }

  if (!prefs) return null;
  return (
    <Box sx={{ px: 2, py: 1 }} role="group" aria-label={tr('Canaux de notification')}>
      <Typography sx={{ fontSize: '0.82rem', fontWeight: 600 }}>{tr('Canaux de notification')}</Typography>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 1 }}>
        <FormControlLabel control={<Switch size="small" checked disabled />} label={<Typography sx={{ fontSize: '0.82rem' }}>{tr('Application (toujours)')}</Typography>} />
        <FormControlLabel
          control={<Switch size="small" checked={prefs.email} disabled={saving} onChange={(e) => void update({ email: e.target.checked })} />}
          label={<Typography sx={{ fontSize: '0.82rem' }}>{tr('E-mail')}</Typography>}
        />
        <FormControlLabel
          control={<Switch size="small" checked={prefs.push} disabled={saving} onChange={(e) => void update({ push: e.target.checked })} />}
          label={<Typography sx={{ fontSize: '0.82rem' }}>{tr('Navigateur')}</Typography>}
        />
      </Box>
      {error && (
        <Typography color="error" sx={{ fontSize: '0.78rem' }}>
          {error}
        </Typography>
      )}
    </Box>
  );
}
