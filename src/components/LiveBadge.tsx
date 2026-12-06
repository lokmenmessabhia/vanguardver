import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { keyframes } from '@mui/material/styles';
import { useI18n } from '../i18n';

const pulse = keyframes`
  0% { box-shadow: 0 0 0 0 rgba(15, 118, 68, 0.45); }
  70% { box-shadow: 0 0 0 7px rgba(15, 118, 68, 0); }
  100% { box-shadow: 0 0 0 0 rgba(15, 118, 68, 0); }
`;

/** Indique que la page se met à jour toute seule, et quand elle l'a fait pour la dernière fois. */
export function LiveBadge({ updatedAt, refreshing }: { updatedAt: Date | null; refreshing?: boolean }) {
  const { tr, lang } = useI18n();
  const locale = lang === 'ar' ? 'ar-DZ' : lang === 'en' ? 'en-US' : 'fr-FR';
  return (
    <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 1 }} role="status" aria-live="polite">
      <Box
        sx={{
          width: 8,
          height: 8,
          borderRadius: '50%',
          bgcolor: 'success.main',
          animation: refreshing ? `${pulse} 1s ease-out infinite` : 'none',
          '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
        }}
      />
      <Typography color="text.secondary" sx={{ fontSize: '0.82rem' }}>
        {tr('En direct')}
        {updatedAt ? ` — ${tr('mis à jour à')} ${updatedAt.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}` : ''}
      </Typography>
    </Box>
  );
}
