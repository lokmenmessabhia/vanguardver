import type { ReactNode } from 'react';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import CardContent from '@mui/material/CardContent';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';

export interface ListColumn<T> {
  key: string;
  label: string;
  render: (row: T) => ReactNode;
  align?: 'left' | 'right' | 'center';
  /** Titre de la carte sur mobile. */
  primary?: boolean;
  /** Masqué dans la carte mobile (information secondaire). */
  hideOnMobile?: boolean;
}

/**
 * Tableau sur grand écran, cartes empilées sur téléphone : chaque ligne devient une carte
 * lisible au pouce (titre + paires libellé / valeur), sans défilement horizontal.
 */
export function ResponsiveList<T>({
  rows,
  columns,
  getKey,
  onRowClick,
  empty,
  actions,
}: {
  rows: T[];
  columns: ListColumn<T>[];
  getKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  empty?: ReactNode;
  /** Boutons d'action par ligne (affichés en fin de ligne ou en bas de la carte). */
  actions?: (row: T) => ReactNode;
}) {
  const theme = useTheme();
  const compact = useMediaQuery(theme.breakpoints.down('md'));

  if (!rows.length) {
    return <Typography color="text.secondary" sx={{ py: 1 }}>{empty}</Typography>;
  }

  if (compact) {
    const primary = columns.find((c) => c.primary) || columns[0];
    const others = columns.filter((c) => c !== primary && !c.hideOnMobile);
    return (
      <Stack spacing={1.25}>
        {rows.map((row) => {
          const body = (
            <CardContent sx={{ py: 1.5, '&:last-child': { pb: 1.5 } }}>
              <Typography sx={{ fontWeight: 600, mb: 0.75 }}>{primary.render(row)}</Typography>
              <Box sx={{ display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 1.5, rowGap: 0.5 }}>
                {others.map((c) => (
                  <Box key={c.key} sx={{ display: 'contents' }}>
                    <Typography color="text.secondary" sx={{ fontSize: '0.82rem' }}>{c.label}</Typography>
                    <Box sx={{ fontSize: '0.88rem', minWidth: 0, overflowWrap: 'anywhere' }}>{c.render(row)}</Box>
                  </Box>
                ))}
              </Box>
              {actions && <Box sx={{ mt: 1.25, display: 'flex', gap: 1, flexWrap: 'wrap' }}>{actions(row)}</Box>}
            </CardContent>
          );
          return (
            <Card key={getKey(row)} variant="outlined">
              {onRowClick && !actions ? <CardActionArea onClick={() => onRowClick(row)}>{body}</CardActionArea> : body}
            </Card>
          );
        })}
      </Stack>
    );
  }

  return (
    <Box sx={{ overflowX: 'auto' }}>
      <Table size="small">
        <TableHead>
          <TableRow>
            {columns.map((c) => (
              <TableCell key={c.key} align={c.align}>{c.label}</TableCell>
            ))}
            {actions && <TableCell />}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((row) => (
            <TableRow
              key={getKey(row)}
              hover={Boolean(onRowClick)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              sx={onRowClick ? { cursor: 'pointer' } : undefined}
            >
              {columns.map((c) => (
                <TableCell key={c.key} align={c.align}>{c.render(row)}</TableCell>
              ))}
              {actions && <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>{actions(row)}</TableCell>}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Box>
  );
}
