import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ErrorIcon from '@mui/icons-material/Error';
import RadioButtonCheckedIcon from '@mui/icons-material/RadioButtonChecked';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';
import { useI18n } from '../i18n';

export interface TimelineStep {
  label: string;
  status: 'done' | 'current' | 'upcoming' | 'error';
  timestamp?: string | null;
  detail?: string;
}

function formatTs(ts?: string | null): string | null {
  if (!ts) return null;
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return ts;
  return d.toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function WorkflowTimeline({
  title,
  steps,
}: {
  title?: string;
  steps: TimelineStep[];
}) {
  const { tr } = useI18n();

  return (
    <Box
      sx={{
        p: 1.25,
        borderRadius: '4px',
        bgcolor: '#FCFCFD',
        border: '1px solid',
        borderColor: 'divider',
      }}
    >
      {title && (
        <Typography variant="caption" fontWeight={600} color="text.secondary" sx={{ display: 'block', mb: 1 }}>
          {tr(title)}
        </Typography>
      )}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: `repeat(${steps.length}, minmax(0, 1fr))` },
          gap: 1.5,
        }}
      >
        {steps.map((step, index) => {
          const ts = formatTs(step.timestamp);
          const color =
            step.status === 'done'
              ? 'success.main'
              : step.status === 'current'
                ? 'warning.main'
                : step.status === 'error'
                  ? 'error.main'
                  : 'text.disabled';
          return (
            <Stack key={`${step.label}-${index}`} direction="row" spacing={1} alignItems="flex-start">
              <Box sx={{ color, mt: 0.2, flexShrink: 0 }}>
                {step.status === 'done' ? (
                  <CheckCircleIcon fontSize="small" />
                ) : step.status === 'error' ? (
                  <ErrorIcon fontSize="small" />
                ) : step.status === 'current' ? (
                  <RadioButtonCheckedIcon fontSize="small" />
                ) : (
                  <RadioButtonUncheckedIcon fontSize="small" />
                )}
              </Box>
              <Box sx={{ minWidth: 0 }}>
                <Stack direction="row" spacing={0.5} alignItems="center" flexWrap="wrap" useFlexGap>
                  <Typography variant="body2" fontWeight={step.status === 'upcoming' ? 400 : 600}>
                    {index + 1}. {tr(step.label)}
                  </Typography>
                  {step.status === 'current' && (
                    <Chip label={tr('En cours')} size="small" color="warning" variant="outlined" sx={{ height: 20 }} />
                  )}
                </Stack>
                {ts && (
                  <Typography variant="caption" color="text.secondary" display="block">
                    {ts}
                  </Typography>
                )}
                {step.detail && (
                  <Typography variant="caption" color="text.secondary" display="block">
                    {tr(step.detail)}
                  </Typography>
                )}
              </Box>
            </Stack>
          );
        })}
      </Box>
    </Box>
  );
}
