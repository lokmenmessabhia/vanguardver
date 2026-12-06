import { type ReactNode } from 'react';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import { brand, fonts } from '../theme';

export const chartPalette = {
  navy: brand.navy,
  navyMid: brand.navyMid,
  azure: brand.azure,
  green: brand.green,
  red: brand.red,
  amber: brand.amber,
  muted: brand.muted,
};

/* ------------------------------------------------------------------ */
/* Shell helpers                                                       */
/* ------------------------------------------------------------------ */

export function ChartHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <Stack
      direction={{ xs: 'column', sm: 'row' }}
      spacing={1}
      alignItems={{ xs: 'flex-start', sm: 'center' }}
      justifyContent="space-between"
      sx={{ mb: 2 }}
    >
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="h3">{title}</Typography>
        {subtitle && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
            {subtitle}
          </Typography>
        )}
      </Box>
      {action}
    </Stack>
  );
}

/* ------------------------------------------------------------------ */
/* Stat card                                                           */
/* ------------------------------------------------------------------ */

export function StatCard({
  label,
  value,
  helper,
}: {
  label: string;
  value: ReactNode;
  helper?: ReactNode;
  icon?: ReactNode;
  accent?: string;
  spark?: number[];
  trend?: { value: number; label?: string };
}) {
  return (
    <Card>
      <CardContent sx={{ py: 1.75 }}>
        <Typography
          variant="caption"
          sx={{
            display: 'block',
            color: 'text.secondary',
            fontWeight: 600,
            textTransform: 'uppercase',
            letterSpacing: '0.06em',
            fontSize: '0.68rem',
          }}
        >
          {label}
        </Typography>
        <Typography
          sx={{
            fontFamily: fonts.display,
            fontSize:
              typeof value === 'string' && value.length > 16
                ? '1.12rem'
                : typeof value === 'string' && value.length > 11
                  ? '1.35rem'
                  : '1.7rem',
            lineHeight: 1.2,
            fontWeight: 600,
            fontVariantNumeric: 'tabular-nums',
            overflowWrap: 'anywhere',
            mt: 0.5,
          }}
        >
          {value}
        </Typography>
        {helper && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, fontSize: '0.82rem' }}>
            {helper}
          </Typography>
        )}
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Vertical bar chart                                                  */
/* ------------------------------------------------------------------ */

export interface BarDatum {
  label: string;
  value: number;
  color?: string;
  hint?: string;
  /** Valeur de référence dessinée en pointillés sur la barre (ex. charge de référence). */
  marker?: number;
}

export function BarChart({
  data,
  height = 190,
  unit = '',
  emptyLabel = 'Aucune donnée disponible',
}: {
  data: BarDatum[];
  height?: number;
  unit?: string;
  emptyLabel?: string;
}) {
  const max = Math.max(1, ...data.map((item) => Math.max(item.value, item.marker ?? 0)));
  const scrollable = data.length > 12;
  if (!data.length) {
    return (
      <Box sx={{ height, display: 'grid', placeItems: 'center' }}>
        <Typography variant="body2" color="text.secondary">
          {emptyLabel}
        </Typography>
      </Box>
    );
  }
  return (
    <Box sx={{ position: 'relative', overflowX: scrollable ? 'auto' : 'visible' }}>
      <Box sx={{ position: 'relative', minWidth: scrollable ? data.length * 52 : undefined }}>
      <Box
        aria-hidden
        sx={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 18,
          bottom: 28,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
        }}
      >
        {[0, 1, 2, 3].map((line) => (
          <Box key={line} sx={{ borderTop: '1px solid', borderColor: 'divider' }} />
        ))}
      </Box>
      <Box
        role="img"
        aria-label={`Graphique en barres : ${data.map((item) => `${item.label} ${item.value}${unit}`).join(', ')}`}
        sx={{
          position: 'relative',
          display: 'grid',
          gridTemplateColumns: `repeat(${data.length}, minmax(0, 1fr))`,
          gap: { xs: 0.75, sm: 1.25 },
          height,
          alignItems: 'end',
        }}
      >
        {data.map((item) => {
          const color = item.color || chartPalette.navy;
          const ratio = item.value / max;
          return (
            <Box
              key={item.label}
              title={item.hint || `${item.label} : ${item.value}${unit}`}
              sx={{
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'flex-end',
                gap: 0.5,
                minWidth: 0,
              }}
            >
              <Typography variant="caption" sx={{ fontWeight: 600, color: 'text.secondary', fontSize: 11, fontVariantNumeric: 'tabular-nums' }}>
                {item.value}
                {unit}
              </Typography>
              <Box sx={{ flex: 1, width: '100%', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', position: 'relative' }}>
                <Box
                  sx={{
                    width: '100%',
                    maxWidth: 42,
                    height: `${Math.max(ratio * 100, item.value > 0 ? 5 : 0)}%`,
                    minHeight: item.value > 0 ? 5 : 0,
                    borderRadius: '3px 3px 0 0',
                    backgroundColor: color,
                    transition: 'height 400ms ease',
                  }}
                />
                {item.marker !== undefined && (
                  <Box
                    aria-hidden
                    sx={{
                      position: 'absolute',
                      bottom: `${(item.marker / max) * 100}%`,
                      width: '100%',
                      maxWidth: 54,
                      borderTop: `2px dashed ${brand.navy}`,
                    }}
                  />
                )}
              </Box>
              <Typography
                variant="caption"
                color="text.secondary"
                noWrap
                sx={{ fontSize: 11, maxWidth: '100%', fontWeight: 500 }}
              >
                {item.label}
              </Typography>
            </Box>
          );
        })}
      </Box>
      </Box>
    </Box>
  );
}

/* ------------------------------------------------------------------ */
/* Horizontal bars (with optional threshold marker)                    */
/* ------------------------------------------------------------------ */

export interface HorizontalBarDatum {
  label: string;
  value: number;
  color?: string;
  marker?: number;
  hint?: string;
}

export function HorizontalBarChart({
  data,
  unit = '',
  max,
  showValue = true,
}: {
  data: HorizontalBarDatum[];
  unit?: string;
  max?: number;
  showValue?: boolean;
}) {
  const upper = Math.max(
    1,
    ...data.map((item) => Math.max(item.value, item.marker ?? 0)),
    max ?? 0,
  );
  return (
    <Stack spacing={1.6}>
      {data.map((item) => {
        const color = item.color || chartPalette.navy;
        const pct = Math.min(100, (item.value / upper) * 100);
        return (
          <Box key={item.label}>
            <Stack direction="row" spacing={1} alignItems="baseline" justifyContent="space-between">
              <Typography variant="body2" fontWeight={600} sx={{ minWidth: 0 }} noWrap title={item.label}>
                {item.label}
              </Typography>
              {showValue && (
                <Typography variant="caption" fontWeight={600} sx={{ color, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                  {item.value}
                  {unit}
                </Typography>
              )}
            </Stack>
            <Box
              sx={{
                position: 'relative',
                mt: 0.5,
                height: 6,
                borderRadius: 1,
                backgroundColor: alpha(color, 0.12),
                overflow: 'hidden',
              }}
              title={item.hint}
              role="img"
              aria-label={item.hint || `${item.label} : ${item.value}${unit}`}
            >
              <Box
                sx={{
                  height: '100%',
                  width: `${pct}%`,
                  borderRadius: 1,
                  backgroundColor: color,
                  transition: 'width 450ms ease',
                }}
              />
              {item.marker != null && (
                <Box
                  sx={{
                    position: 'absolute',
                    top: -2,
                    bottom: -2,
                    left: `calc(${Math.min(100, (item.marker / upper) * 100)}% - 1px)`,
                    width: 1,
                    backgroundColor: brand.navy,
                  }}
                />
              )}
            </Box>
          </Box>
        );
      })}
    </Stack>
  );
}

/* ------------------------------------------------------------------ */
/* Donut chart                                                         */
/* ------------------------------------------------------------------ */

export interface DonutSegment {
  label: string;
  value: number;
  color: string;
}

export function DonutChart({
  segments,
  size = 168,
  thickness = 18,
  centerValue,
  centerLabel,
  showLegend = true,
  stacked = false,
}: {
  segments: DonutSegment[];
  size?: number;
  thickness?: number;
  centerValue?: ReactNode;
  centerLabel?: string;
  showLegend?: boolean;
  stacked?: boolean;
}) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  const radius = 50 - thickness / 2;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  const visible = segments.filter((segment) => segment.value > 0);

  return (
    <Stack
      direction={{ xs: 'column', sm: showLegend && !stacked ? 'row' : 'column' }}
      spacing={2}
      alignItems="center"
      justifyContent="center"
    >
      <Box
        role="img"
        aria-label={`Répartition : ${segments.map((segment) => `${segment.label} ${segment.value}`).join(', ')}`}
        sx={{ position: 'relative', width: size, height: size, flexShrink: 0 }}
      >
        <svg viewBox="0 0 120 120" width={size} height={size}>
          <circle
            cx="60"
            cy="60"
            r={radius}
            fill="none"
            stroke={alpha(brand.navy, 0.07)}
            strokeWidth={thickness}
          />
          <g transform="rotate(-90 60 60)">
            {visible.map((segment) => {
              const fraction = total > 0 ? segment.value / total : 0;
              const length = fraction * circumference;
              const circle = (
                <circle
                  key={segment.label}
                  cx="60"
                  cy="60"
                  r={radius}
                  fill="none"
                  stroke={segment.color}
                  strokeWidth={thickness}
                  strokeDasharray={`${Math.max(length - 2, 0)} ${circumference - Math.max(length - 2, 0)}`}
                  strokeDashoffset={-offset}
                  strokeLinecap="butt"
                />
              );
              offset += length;
              return circle;
            })}
          </g>
        </svg>
        <Box
          sx={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            px: 2,
          }}
        >
          <Typography
            sx={{
              fontFamily: fonts.display,
              fontSize: size > 150 ? '1.5rem' : '1.25rem',
              fontWeight: 600,
              lineHeight: 1,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {centerValue ?? total}
          </Typography>
          {centerLabel && (
            <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, fontWeight: 500 }}>
              {centerLabel}
            </Typography>
          )}
        </Box>
      </Box>
      {showLegend && (
        <Stack
          spacing={1}
          sx={{ minWidth: 0, width: { xs: '100%', sm: stacked ? '100%' : 'auto' } }}
        >
          {segments.map((segment) => (
            <Stack key={segment.label} direction="row" spacing={1} alignItems="center" justifyContent="space-between">
              <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
                <Box sx={{ width: 8, height: 8, borderRadius: '2px', backgroundColor: segment.color, flexShrink: 0 }} />
                <Typography variant="body2" color="text.secondary" noWrap>
                  {segment.label}
                </Typography>
              </Stack>
              <Typography variant="body2" fontWeight={600} sx={{ pl: 1, fontVariantNumeric: 'tabular-nums' }}>
                {segment.value}
              </Typography>
            </Stack>
          ))}
        </Stack>
      )}
    </Stack>
  );
}

/* ------------------------------------------------------------------ */
/* Progress ring                                                       */
/* ------------------------------------------------------------------ */

export function ProgressRing({
  value,
  size = 132,
  thickness = 12,
  color = brand.azure,
  label,
  caption,
}: {
  value: number;
  size?: number;
  thickness?: number;
  color?: string;
  label?: string;
  caption?: string;
}) {
  const clamped = Math.max(0, Math.min(100, value));
  const radius = 50 - thickness / 2;
  const circumference = 2 * Math.PI * radius;
  const dash = (clamped / 100) * circumference;
  return (
    <Stack alignItems="center" spacing={1}>
      <Box sx={{ position: 'relative', width: size, height: size }}>
        <svg viewBox="0 0 120 120" width={size} height={size} role="img" aria-label={`${label || 'Progression'} : ${Math.round(clamped)} %`}>
          <circle cx="60" cy="60" r={radius} fill="none" stroke={alpha(color, 0.12)} strokeWidth={thickness} />
          <circle
            cx="60"
            cy="60"
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={thickness}
            strokeLinecap="butt"
            strokeDasharray={`${dash} ${circumference - dash}`}
            transform="rotate(-90 60 60)"
            style={{ transition: 'stroke-dasharray 500ms ease' }}
          />
        </svg>
        <Box
          sx={{
            position: 'absolute',
            inset: 0,
            display: 'grid',
            placeItems: 'center',
            textAlign: 'center',
          }}
        >
          <Box>
            <Typography
              sx={{
                fontFamily: fonts.display,
                fontSize: '1.3rem',
                fontWeight: 600,
                lineHeight: 1,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {Math.round(clamped)}%
            </Typography>
            {caption && (
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 500 }}>
                {caption}
              </Typography>
            )}
          </Box>
        </Box>
      </Box>
      {label && (
        <Typography variant="body2" color="text.secondary" fontWeight={500} textAlign="center">
          {label}
        </Typography>
      )}
    </Stack>
  );
}
