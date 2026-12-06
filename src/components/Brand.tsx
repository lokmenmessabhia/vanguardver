import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import { brand, fonts } from '../theme';

export function BrandLogo({
  size = 50,
  inverted = false,
  showText = true,
}: {
  size?: number;
  inverted?: boolean;
  showText?: boolean;
}) {
  return (
    <Stack direction="row" spacing={1.5} alignItems="center" sx={{ minWidth: 0 }}>
      <Box
        sx={{
          // Le logo de l'université est plus large que haut : la pastille suit ses proportions.
          width: Math.round(size * 1.22),
          height: size,
          borderRadius: '6px',
          backgroundColor: '#ffffff',
          border: `1px solid ${inverted ? alpha('#ffffff', 0.16) : brand.border}`,
          display: 'grid',
          placeItems: 'center',
          p: 0.25,
          flexShrink: 0,
        }}
      >
        <Box
          component="img"
          src="/logo-ubma.png"
          alt="Logo Université Badji Mokhtar Annaba"
          sx={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
        />
      </Box>
      {showText && (
        <Box sx={{ minWidth: 0 }}>
          <Typography
            sx={{
              fontFamily: fonts.display,
              fontWeight: 600,
              fontSize: '1.02rem',
              letterSpacing: '-0.01em',
              lineHeight: 1.2,
              color: inverted ? '#ffffff' : brand.navy,
            }}
            noWrap
          >
            PUI · R2 Pédagogie
          </Typography>
          <Typography
            variant="caption"
            sx={{
              display: 'block',
              fontWeight: 500,
              letterSpacing: '0.05em',
              color: inverted ? alpha('#ffffff', 0.6) : brand.textSecondary,
            }}
            noWrap
          >
            UBMA · UNISOL
          </Typography>
        </Box>
      )}
    </Stack>
  );
}
