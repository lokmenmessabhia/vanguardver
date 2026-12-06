import type { ReactNode } from 'react';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { brand } from '../theme';

/** État vide calme : icône, titre, explication, action facultative. Textes déjà traduits. */
export function EmptyState({
  icon,
  title,
  description,
  action,
  compact = false,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <Box
      sx={{
        border: `1px dashed ${brand.borderStrong}`,
        borderRadius: 1,
        backgroundColor: 'background.paper',
        px: 3,
        py: compact ? 3 : 5,
        textAlign: 'center',
      }}
    >
      <Stack spacing={1} alignItems="center">
        {icon && (
          <Box aria-hidden sx={{ color: 'text.secondary', '& svg': { fontSize: compact ? 32 : 40 } }}>
            {icon}
          </Box>
        )}
        <Typography fontWeight={600}>{title}</Typography>
        {description && (
          <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 520 }}>
            {description}
          </Typography>
        )}
        {action && <Box sx={{ pt: 1 }}>{action}</Box>}
      </Stack>
    </Box>
  );
}
