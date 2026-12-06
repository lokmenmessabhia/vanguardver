import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import DownloadIcon from '@mui/icons-material/Download';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import InsertDriveFileOutlinedIcon from '@mui/icons-material/InsertDriveFileOutlined';
import { ApiError, downloadWithAuth, fetchBlobUrl, type BlobUrlHandle } from '../api';
import { useI18n } from '../i18n';
import { brand } from '../theme';
import { previewKind, previewMime } from '../utils/fileTypes';

const MAX_TEXT_CHARS = 200_000;

type PreviewState =
  | { status: 'loading' }
  | { status: 'ready'; handle: BlobUrlHandle; text?: string }
  | { status: 'error'; message: string; forbidden: boolean };

export interface FilePreviewProps {
  /** Chemin API protégé (ex. `/resources/:id/download`). Jamais une URL publique du stockage. */
  path: string;
  filename: string;
  mimeType?: string;
  height?: number | string;
  /** Appelé une fois le fichier chargé (pour mettre à jour un compteur ou les récents). */
  onLoaded?: () => void;
  /** Appelé après un téléchargement réussi depuis l'aperçu. */
  onDownloaded?: () => void;
}

/**
 * Aperçu natif d'un fichier protégé : PDF (iframe), image, vidéo, texte.
 * Le fichier est récupéré avec l'authentification de l'application puis affiché via une URL blob:
 * révoquée à la fermeture. Les autres formats (DOC, PPT…) proposent le téléchargement.
 */
export function FilePreview({ path, filename, mimeType, height = 520, onLoaded, onDownloaded }: FilePreviewProps) {
  const { tr } = useI18n();
  const kind = previewKind(filename, mimeType);
  const [state, setState] = useState<PreviewState>({ status: 'loading' });
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  useEffect(() => {
    if (kind === 'unsupported') return undefined;
    let cancelled = false;
    let handle: BlobUrlHandle | null = null;
    setState({ status: 'loading' });
    setDownloadError(null);

    (async () => {
      try {
        handle = await fetchBlobUrl(path, { mimeType: previewMime(filename, mimeType) });
        if (cancelled) {
          handle.revoke();
          return;
        }
        let text: string | undefined;
        if (kind === 'text') {
          const raw = await (await fetch(handle.url)).text();
          text = raw.length > MAX_TEXT_CHARS ? `${raw.slice(0, MAX_TEXT_CHARS)}\n…` : raw;
        }
        if (cancelled) return;
        setState({ status: 'ready', handle, text });
        onLoaded?.();
      } catch (err) {
        if (cancelled) return;
        const forbidden = err instanceof ApiError && (err.status === 403 || err.status === 401);
        setState({
          status: 'error',
          forbidden,
          message: forbidden
            ? tr('Vous n’êtes pas autorisé à consulter ce fichier.')
            : err instanceof Error
              ? err.message
              : tr('Aperçu indisponible.'),
        });
      }
    })();

    return () => {
      cancelled = true;
      handle?.revoke();
    };
    // onLoaded est volontairement exclu : un nouveau rendu du parent ne doit pas recharger le fichier.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, filename, mimeType, kind]);

  async function download() {
    setDownloadError(null);
    // Le fichier est déjà en mémoire : pas de second appel serveur.
    if (state.status === 'ready') {
      const anchor = document.createElement('a');
      anchor.href = state.handle.url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      onDownloaded?.();
      return;
    }
    setDownloading(true);
    try {
      await downloadWithAuth(path, filename);
      onDownloaded?.();
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : tr('Téléchargement impossible.'));
    } finally {
      setDownloading(false);
    }
  }

  const frameSx = {
    width: '100%',
    height,
    border: `1px solid ${brand.border}`,
    borderRadius: 1,
    backgroundColor: brand.canvas,
    display: 'block',
  } as const;

  const actions = (
    <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
      <Button
        size="small"
        variant="outlined"
        startIcon={<DownloadIcon />}
        onClick={() => void download()}
        disabled={downloading || (state.status === 'error' && state.forbidden)}
      >
        {tr('Télécharger')}
      </Button>
      {state.status === 'ready' && kind === 'pdf' && (
        <Button
          size="small"
          startIcon={<OpenInNewIcon />}
          component="a"
          href={state.handle.url}
          target="_blank"
          rel="noopener"
        >
          {tr('Ouvrir dans un onglet')}
        </Button>
      )}
    </Stack>
  );

  let body;
  if (kind === 'unsupported') {
    body = (
      <Box
        sx={{ ...frameSx, height: 'auto', minHeight: 180, display: 'grid', placeItems: 'center', p: 3, textAlign: 'center' }}
      >
        <Stack spacing={1} alignItems="center">
          <InsertDriveFileOutlinedIcon sx={{ fontSize: 40, color: 'text.secondary' }} aria-hidden />
          <Typography fontWeight={600}>{tr('Aperçu non disponible')}</Typography>
          <Typography variant="body2" color="text.secondary">
            {tr('Ce format s’ouvre après téléchargement.')}
          </Typography>
        </Stack>
      </Box>
    );
  } else if (state.status === 'loading') {
    body = <Skeleton variant="rounded" sx={{ width: '100%', height }} aria-label={tr('Chargement de l’aperçu')} />;
  } else if (state.status === 'error') {
    body = <Alert severity={state.forbidden ? 'warning' : 'error'}>{state.message}</Alert>;
  } else if (kind === 'pdf') {
    body = <Box component="iframe" src={state.handle.url} title={`${tr('Aperçu')} — ${filename}`} sx={frameSx} />;
  } else if (kind === 'image') {
    body = (
      <Box
        component="img"
        src={state.handle.url}
        alt={`${tr('Aperçu')} — ${filename}`}
        sx={{ ...frameSx, objectFit: 'contain' }}
      />
    );
  } else if (kind === 'video') {
    body = (
      <Box
        component="video"
        src={state.handle.url}
        controls
        preload="metadata"
        aria-label={`${tr('Aperçu')} — ${filename}`}
        sx={{ ...frameSx, backgroundColor: '#000' }}
      />
    );
  } else {
    body = (
      <Box
        component="pre"
        tabIndex={0}
        aria-label={`${tr('Aperçu')} — ${filename}`}
        sx={{
          ...frameSx,
          m: 0,
          p: 2,
          overflow: 'auto',
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-word',
          fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace',
          fontSize: '0.82rem',
          backgroundColor: '#fff',
          '&:focus-visible': { outline: `2px solid ${brand.azure}`, outlineOffset: 2 },
        }}
      >
        {state.text}
      </Box>
    );
  }

  return (
    <Stack spacing={1.5} sx={{ minWidth: 0 }}>
      <Box role="status" aria-live="polite" sx={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
        {kind !== 'unsupported' && state.status === 'loading' ? tr('Chargement de l’aperçu') : ''}
        {state.status === 'error' ? state.message : ''}
      </Box>
      {body}
      {actions}
      {downloadError && <Alert severity="error">{downloadError}</Alert>}
    </Stack>
  );
}
