import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent, type ReactElement } from 'react';
import Accordion from '@mui/material/Accordion';
import AccordionDetails from '@mui/material/AccordionDetails';
import AccordionSummary from '@mui/material/AccordionSummary';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Collapse from '@mui/material/Collapse';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import MenuItem from '@mui/material/MenuItem';
import Skeleton from '@mui/material/Skeleton';
import Snackbar from '@mui/material/Snackbar';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { alpha, useTheme } from '@mui/material/styles';
import AddIcon from '@mui/icons-material/Add';
import ArticleOutlinedIcon from '@mui/icons-material/ArticleOutlined';
import CloseIcon from '@mui/icons-material/Close';
import CloudUploadOutlinedIcon from '@mui/icons-material/CloudUploadOutlined';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import DownloadIcon from '@mui/icons-material/Download';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import FolderIcon from '@mui/icons-material/Folder';
import FolderOffOutlinedIcon from '@mui/icons-material/FolderOffOutlined';
import HistoryIcon from '@mui/icons-material/History';
import InsertDriveFileOutlinedIcon from '@mui/icons-material/InsertDriveFileOutlined';
import MenuBookIcon from '@mui/icons-material/MenuBook';
import MovieOutlinedIcon from '@mui/icons-material/MovieOutlined';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import PictureAsPdfOutlinedIcon from '@mui/icons-material/PictureAsPdfOutlined';
import SchoolIcon from '@mui/icons-material/School';
import SearchIcon from '@mui/icons-material/Search';
import SearchOffIcon from '@mui/icons-material/SearchOff';
import SlideshowOutlinedIcon from '@mui/icons-material/SlideshowOutlined';
import StarIcon from '@mui/icons-material/Star';
import StarBorderIcon from '@mui/icons-material/StarBorder';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import type {
  Group,
  Module,
  Resource,
  ResourceType,
  ResourceVersion,
  Room,
  UserProfile,
} from '../../shared/types';
import { apiFetch, downloadWithAuth } from '../api';
import { useAuth } from '../auth/AuthProvider';
import { TeacherRemindersDialog } from '../components/TeacherRemindersDialog';
import SendIcon from '@mui/icons-material/Send';
import { EmptyState } from '../components/EmptyState';
import { FilePreview } from '../components/FilePreview';
import { PageHeader } from '../components/PageHeader';
import { ChartHeader, DonutChart, HorizontalBarChart, chartPalette } from '../components/charts';
import { useRealtimeTableSync } from '../hooks/useRealtimeTableSync';
import { useI18n } from '../i18n';
import { brand } from '../theme';
import { fileExtension } from '../utils/fileTypes';
import { readFavorites, readRecents, recordRecent, toggleFavorite, type RecentEntry } from '../utils/localStore';

interface Catalog {
  modules: (Module & { id: string })[];
  groups: (Group & { id: string })[];
  teachers: (UserProfile & { id: string })[];
  rooms: (Room & { id: string })[];
}

const TYPE_LABELS: Record<ResourceType, string> = {
  cours: 'Cours',
  td: 'TD',
  annales: 'Annales',
  bibliographie: 'Bibliographie',
  video: 'Vidéo',
};

type SortKey = 'recent' | 'downloads' | 'az';
const SORT_LABELS: Record<SortKey, string> = {
  recent: 'Plus récent',
  downloads: 'Plus téléchargé',
  az: 'A-Z',
};

/** Formats acceptés par le serveur (services/resources.ts). */
const ACCEPTED_EXTENSIONS = ['pdf', 'ppt', 'pptx', 'mp4', 'doc', 'docx', 'txt'];
const ACCEPT_ATTR = ACCEPTED_EXTENSIONS.map((ext) => `.${ext}`).join(',');
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const NEW_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

function fileIcon(filename: string): ReactElement {
  const ext = fileExtension(filename);
  if (ext === 'pdf') return <PictureAsPdfOutlinedIcon />;
  if (ext === 'ppt' || ext === 'pptx') return <SlideshowOutlinedIcon />;
  if (ext === 'doc' || ext === 'docx') return <DescriptionOutlinedIcon />;
  if (ext === 'mp4' || ext === 'webm') return <MovieOutlinedIcon />;
  if (ext === 'txt') return <ArticleOutlinedIcon />;
  return <InsertDriveFileOutlinedIcon />;
}

function titleFromFile(name: string): string {
  return name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
}

export function ResourcesPage() {
  const { role, claims, user, delegation } = useAuth();
  const canRemind = role === 'N1' && !delegation;
  const [remindOpen, setRemindOpen] = useState(false);
  const { lang, tr } = useI18n();
  const theme = useTheme();
  const desktop = useMediaQuery(theme.breakpoints.up('lg'));
  const fullScreenDialog = useMediaQuery(theme.breakpoints.down('sm'));
  const locale = lang === 'ar' ? 'ar-DZ' : lang === 'en' ? 'en-US' : 'fr-FR';
  const uid = user?.uid || '';

  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [moduleId, setModuleId] = useState('');
  const [treeOpen, setTreeOpen] = useState(false);
  const [openSpecialities, setOpenSpecialities] = useState<Record<string, boolean>>({});
  const [openLevels, setOpenLevels] = useState<Record<string, boolean>>({});
  const [resources, setResources] = useState<Resource[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [snackbar, setSnackbar] = useState<string | null>(null);

  // Recherche, filtres, tri
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<ResourceType | 'all'>('all');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [onlyRecents, setOnlyRecents] = useState(false);
  const [sort, setSort] = useState<SortKey>('recent');

  // Favoris et récents, par utilisateur (localStorage)
  const [favorites, setFavorites] = useState<string[]>([]);
  const [recents, setRecents] = useState<RecentEntry[]>([]);
  useEffect(() => {
    setFavorites(readFavorites(uid));
    setRecents(readRecents(uid));
  }, [uid]);

  // Aperçu
  const [preview, setPreview] = useState<Resource | null>(null);

  // Dépôt (avec file d'attente pour le glisser-déposer multiple)
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadType, setUploadType] = useState<ResourceType>('cours');
  const [uploadTitle, setUploadTitle] = useState('');
  const [audienceGroupeId, setAudienceGroupeId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [queue, setQueue] = useState<File[]>([]);
  const [queueTotal, setQueueTotal] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [submitting, setSubmitting] = useState(false);

  const [detail, setDetail] = useState<{ resource: Resource; versions: ResourceVersion[] } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [versionTarget, setVersionTarget] = useState<Resource | null>(null);
  const [versionFile, setVersionFile] = useState<File | null>(null);
  const [versionComment, setVersionComment] = useState('');
  const [directId, setDirectId] = useState('RESS-M2-TD-G1');
  const [directError, setDirectError] = useState<string | null>(null);

  const canUpload = role === 'A2' && (claims?.moduleIds || []).includes(moduleId);
  const seesStats = role === 'A2' || role === 'N1' || role === 'N2' || role === 'N3';

  const loadCatalog = useCallback(async () => {
    try {
      const data = await apiFetch<Catalog>('/catalog');
      setCatalog(data);
      if (data.modules.length) {
        setModuleId((current) => current || data.modules[0].id);
        setOpenSpecialities((prev) => {
          if (Object.keys(prev).length > 0) return prev;
          const next: Record<string, boolean> = {};
          for (const mod of data.modules) next[mod.specialite] = true;
          return next;
        });
        setOpenLevels((prev) => {
          if (Object.keys(prev).length > 0) return prev;
          const next: Record<string, boolean> = {};
          for (const mod of data.modules) next[`${mod.specialite}::${mod.niveau}`] = true;
          return next;
        });
      } else {
        setLoading(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Catalogue indisponible.'));
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const loadResources = useCallback(
    async (silent = false) => {
      if (!moduleId) return;
      if (!silent) setLoading(true);
      setError(null);
      try {
        const items = await apiFetch<Resource[]>(`/resources?moduleId=${encodeURIComponent(moduleId)}`);
        setResources(items);
        if (items.length) {
          setDirectId((current) =>
            current === 'RESS-M2-TD-G1' && !items.some((r) => r.id === current) ? items[0].id : current,
          );
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : tr('Impossible de charger les ressources.'));
        setResources([]);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [moduleId],
  );

  useEffect(() => {
    void loadResources(false);
  }, [loadResources]);

  useRealtimeTableSync(['ressources', 'ressource_versions', 'modules', 'groupes'], () => {
    void loadCatalog();
    void loadResources(true);
    setCrossRefresh((n) => n + 1);
    if (detail?.resource.id) {
      apiFetch<{ resource: Resource; versions: ResourceVersion[] }>(`/resources/${detail.resource.id}`)
        .then(setDetail)
        .catch(() => undefined);
    }
  });

  // Arborescence Spécialité → Niveau → Module (R-02)
  const moduleTree = useMemo(() => {
    const tree = new Map<string, Map<string, (Module & { id: string })[]>>();
    for (const mod of catalog?.modules || []) {
      const levels = tree.get(mod.specialite) || new Map<string, (Module & { id: string })[]>();
      const list = levels.get(mod.niveau) || [];
      list.push(mod);
      levels.set(mod.niveau, list);
      tree.set(mod.specialite, levels);
    }
    return tree;
  }, [catalog?.modules]);

  const selectedModule = catalog?.modules.find((module) => module.id === moduleId);
  const eligibleGroups = useMemo(
    () => (catalog?.groups || []).filter((group) => !selectedModule || group.departement === selectedModule.departement),
    [catalog?.groups, selectedModule],
  );

  const recentIds = useMemo(() => new Set(recents.map((r) => r.id)), [recents]);
  const favoriteIds = useMemo(() => new Set(favorites), [favorites]);

  // Favoris et récents couvrent tous les modules : chaque ressource est relue via GET /resources/:id
  // (le serveur vérifie les droits ; une ressource supprimée ou devenue inaccessible est ignorée).
  const crossModule = onlyFavorites || onlyRecents;
  const crossIds = useMemo(
    () => (onlyFavorites ? favorites : onlyRecents ? recents.map((r) => r.id) : []),
    [onlyFavorites, onlyRecents, favorites, recents],
  );
  const crossKey = crossIds.join('|');
  const [crossResources, setCrossResources] = useState<Resource[] | null>(null);
  const [crossLoading, setCrossLoading] = useState(false);
  const [crossRefresh, setCrossRefresh] = useState(0);
  useEffect(() => {
    if (!crossModule) {
      setCrossResources(null);
      return;
    }
    let cancelled = false;
    const ids = crossKey ? crossKey.split('|') : [];
    setCrossLoading(true);
    void Promise.allSettled(
      ids.map((id) => apiFetch<{ resource: Resource }>(`/resources/${encodeURIComponent(id)}`)),
    ).then((results) => {
      if (cancelled) return;
      setCrossResources(
        results.flatMap((result) => (result.status === 'fulfilled' ? [result.value.resource] : [])),
      );
      setCrossLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [crossModule, crossKey, crossRefresh]);
  const listSource = crossModule ? crossResources || [] : resources;
  const moduleLabel = useCallback(
    (id: string) => {
      const mod = catalog?.modules.find((m) => m.id === id);
      return mod ? `${mod.id} — ${mod.intitule}` : id;
    },
    [catalog?.modules],
  );
  const filtersActive = Boolean(search.trim()) || typeFilter !== 'all' || onlyFavorites || onlyRecents || sort !== 'recent';

  const visible = useMemo(() => {
    const query = normalize(search.trim());
    const recentRank = new Map(recents.map((r, index) => [r.id, index]));
    const list = listSource.filter(
      (r) =>
        (!query || normalize(`${r.intitule} ${r.auteurNom} ${r.fichierNom}`).includes(query)) &&
        (typeFilter === 'all' || r.type === typeFilter) &&
        (!onlyFavorites || favoriteIds.has(r.id)) &&
        (!onlyRecents || recentIds.has(r.id)),
    );
    return list.sort((a, b) => {
      if (onlyRecents) return (recentRank.get(a.id) ?? 0) - (recentRank.get(b.id) ?? 0);
      if (sort === 'downloads') return (b.telechargements || 0) - (a.telechargements || 0);
      if (sort === 'az') return a.intitule.localeCompare(b.intitule, locale);
      return new Date(b.date).getTime() - new Date(a.date).getTime();
    });
  }, [listSource, search, typeFilter, onlyFavorites, onlyRecents, sort, favoriteIds, recentIds, recents, locale]);

  function resetFilters() {
    setSearch('');
    setTypeFilter('all');
    setOnlyFavorites(false);
    setOnlyRecents(false);
    setSort('recent');
  }

  const totalDownloads = useMemo(() => resources.reduce((sum, r) => sum + (r.telechargements || 0), 0), [resources]);
  const typeSegments = (Object.keys(TYPE_LABELS) as ResourceType[]).map((type, index) => ({
    label: tr(TYPE_LABELS[type]),
    value: resources.filter((resource) => resource.type === type).length,
    color: [chartPalette.navy, chartPalette.azure, chartPalette.green, chartPalette.amber, chartPalette.red][index % 5],
  }));
  const downloadBars = [...resources]
    .sort((a, b) => (b.telechargements || 0) - (a.telechargements || 0))
    .slice(0, 6)
    .map((resource, index) => ({
      label: resource.intitule,
      value: resource.telechargements || 0,
      color: [chartPalette.azure, chartPalette.navy, chartPalette.green, chartPalette.amber, chartPalette.red, chartPalette.muted][index % 6],
    }));

  const markRecent = useCallback((id: string) => setRecents(recordRecent(uid, id)), [uid]);

  function onToggleFavorite(resource: Resource) {
    const next = toggleFavorite(uid, resource.id);
    setFavorites(next);
    setSnackbar(tr(next.includes(resource.id) ? 'Ajouté aux favoris.' : 'Retiré des favoris.'));
  }

  // ===== Dépôt =====
  function loadIntoDialog(next: File | null) {
    setFile(next);
    setUploadTitle(next ? titleFromFile(next.name) : '');
    setUploadType(next && fileExtension(next.name) === 'mp4' ? 'video' : 'cours');
  }

  function startQueue(files: File[]) {
    const accepted: File[] = [];
    const rejected: string[] = [];
    for (const item of files) {
      if (!ACCEPTED_EXTENSIONS.includes(fileExtension(item.name)) || item.size > MAX_UPLOAD_BYTES) rejected.push(item.name);
      else accepted.push(item);
    }
    if (rejected.length) {
      setSnackbar(`${tr('Fichier(s) ignoré(s) : format ou taille non acceptés')} — ${rejected.join(', ')}`);
    }
    if (!accepted.length) return;
    setQueue(accepted);
    setQueueTotal(accepted.length);
    setAudienceGroupeId('');
    loadIntoDialog(accepted[0]);
    setUploadOpen(true);
  }

  function closeUpload() {
    setUploadOpen(false);
    setQueue([]);
    setQueueTotal(0);
    loadIntoDialog(null);
    setAudienceGroupeId('');
  }

  function advanceQueue() {
    const rest = queue.slice(1);
    if (rest.length) {
      setQueue(rest);
      loadIntoDialog(rest[0]);
    } else {
      closeUpload();
    }
  }

  async function submitUpload(event: FormEvent) {
    event.preventDefault();
    if (!file) return;
    setSubmitting(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('fichier', file);
      form.append('moduleId', moduleId);
      form.append('type', uploadType);
      form.append('intitule', uploadTitle);
      if (audienceGroupeId) form.append('audienceGroupeId', audienceGroupeId);
      await apiFetch('/resources', { method: 'POST', body: form });
      setSnackbar(tr('Ressource déposée. Elle est visible immédiatement pour vous et les étudiants autorisés.'));
      if (queue.length > 1) advanceQueue();
      else closeUpload();
      await loadResources(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Dépôt impossible.'));
    } finally {
      setSubmitting(false);
    }
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragOver(false);
    startQueue(Array.from(event.dataTransfer.files || []));
  }

  async function submitVersion(event: FormEvent) {
    event.preventDefault();
    if (!versionTarget || !versionFile) return;
    setSubmitting(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('fichier', versionFile);
      form.append('commentaire', versionComment);
      await apiFetch(`/resources/${versionTarget.id}/versions`, { method: 'POST', body: form });
      setVersionTarget(null);
      setVersionFile(null);
      setVersionComment('');
      setSnackbar(tr('Nouvelle version publiée.'));
      await loadResources(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Versionnement impossible.'));
    } finally {
      setSubmitting(false);
    }
  }

  async function openDetail(resource: Resource) {
    setDetailLoading(true);
    setError(null);
    try {
      setDetail(await apiFetch<{ resource: Resource; versions: ResourceVersion[] }>(`/resources/${resource.id}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Détail indisponible.'));
    } finally {
      setDetailLoading(false);
    }
  }

  async function download(resource: Resource, versionId?: string) {
    setDirectError(null);
    try {
      await downloadWithAuth(
        `/resources/${resource.id}/download${versionId ? `?version=${versionId}` : ''}`,
        `${resource.intitule}.${resource.fichierNom.split('.').pop() || 'bin'}`,
      );
      markRecent(resource.id);
      await loadResources(true);
    } catch (err) {
      const message = err instanceof Error ? err.message : tr('Téléchargement impossible.');
      setDirectError(message);
      setError(message);
    }
  }

  async function testDirectAccess() {
    setDirectError(null);
    try {
      await downloadWithAuth(`/resources/${directId}/download`, 'acces-direct');
      setSnackbar(tr('Accès autorisé : le fichier a été téléchargé.'));
    } catch (err) {
      setDirectError(err instanceof Error ? err.message : tr('Accès refusé.'));
    }
  }

  function selectModule(id: string) {
    setModuleId(id);
    if (!desktop) setTreeOpen(false);
  }

  // ===== Rendu =====
  const treeList = (
    <List dense disablePadding aria-label={tr('Arborescence des modules')}>
      {[...moduleTree.entries()].map(([specialite, levels]) => {
        const specOpen = Boolean(openSpecialities[specialite]);
        return (
          <Box key={specialite}>
            <ListItemButton
              onClick={() => setOpenSpecialities((prev) => ({ ...prev, [specialite]: !specOpen }))}
              aria-expanded={specOpen}
              sx={{ borderRadius: 1.5 }}
            >
              <ListItemIcon sx={{ minWidth: 32 }}>
                <FolderIcon fontSize="small" color="primary" />
              </ListItemIcon>
              <ListItemText primary={specialite} primaryTypographyProps={{ fontWeight: 700, variant: 'body2' }} />
              {specOpen ? <ExpandLessIcon fontSize="small" /> : <ExpandMoreIcon fontSize="small" />}
            </ListItemButton>
            <Collapse in={specOpen} timeout="auto" unmountOnExit>
              <List dense disablePadding sx={{ paddingInlineStart: 2 }}>
                {[...levels.entries()].map(([niveau, mods]) => {
                  const levelKey = `${specialite}::${niveau}`;
                  const levelOpen = Boolean(openLevels[levelKey]);
                  return (
                    <Box key={levelKey}>
                      <ListItemButton
                        onClick={() => setOpenLevels((prev) => ({ ...prev, [levelKey]: !levelOpen }))}
                        aria-expanded={levelOpen}
                        sx={{ borderRadius: 1.5 }}
                      >
                        <ListItemIcon sx={{ minWidth: 30 }}>
                          <SchoolIcon fontSize="small" sx={{ color: 'text.secondary' }} />
                        </ListItemIcon>
                        <ListItemText primary={niveau} primaryTypographyProps={{ fontWeight: 600, variant: 'body2' }} />
                        {levelOpen ? <ExpandLessIcon fontSize="small" /> : <ExpandMoreIcon fontSize="small" />}
                      </ListItemButton>
                      <Collapse in={levelOpen} timeout="auto" unmountOnExit>
                        <List dense disablePadding sx={{ paddingInlineStart: 2 }}>
                          {mods.map((mod) => (
                            <ListItemButton
                              key={mod.id}
                              selected={moduleId === mod.id}
                              aria-current={moduleId === mod.id ? 'true' : undefined}
                              onClick={() => selectModule(mod.id)}
                              sx={{ borderRadius: 1.5, mb: 0.25 }}
                            >
                              <ListItemIcon sx={{ minWidth: 28 }}>
                                <MenuBookIcon fontSize="small" />
                              </ListItemIcon>
                              <ListItemText primary={`${mod.id} — ${mod.intitule}`} primaryTypographyProps={{ variant: 'body2' }} />
                            </ListItemButton>
                          ))}
                        </List>
                      </Collapse>
                    </Box>
                  );
                })}
              </List>
            </Collapse>
          </Box>
        );
      })}
    </List>
  );

  const moduleInfo = selectedModule && (
    <Stack spacing={1}>
      <Typography variant="body2" color="text.secondary">
        {selectedModule.specialite} · {selectedModule.niveau}
      </Typography>
      <Chip label={selectedModule.departement} size="small" variant="outlined" sx={{ alignSelf: 'flex-start' }} />
      <Typography variant="caption" color="text.secondary">
        {tr('Seuil d’absence')} : {selectedModule.seuilAbsences} {tr('absences injustifiées')}
      </Typography>
    </Stack>
  );

  const ceilCard = (
    <Card>
      <CardContent>
        <Typography variant="h3" gutterBottom>
          {tr('CEIL — Langues (Bonus)')}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          {tr('Accès aux ressources linguistiques du Centre d’Enseignement Intensif des Langues.')}
        </Typography>
        <Button
          size="small"
          variant="outlined"
          endIcon={<OpenInNewIcon />}
          component="a"
          href="https://www.univ-alger.dz/"
          target="_blank"
          rel="noopener noreferrer"
          fullWidth
        >
          {tr('Ouvrir les ressources CEIL')}
        </Button>
      </CardContent>
    </Card>
  );

  const filterChip = (label: string, active: boolean, onClick: () => void, icon?: ReactElement) => (
    <Chip
      label={label}
      icon={icon}
      clickable
      onClick={onClick}
      aria-pressed={active}
      variant={active ? 'filled' : 'outlined'}
      sx={
        active
          ? { backgroundColor: brand.navy, color: '#fff', '& .MuiChip-icon': { color: '#fff' }, '&:hover': { backgroundColor: brand.navyMid } }
          : { backgroundColor: '#fff' }
      }
    />
  );

  const isNew = (r: Resource) => Date.now() - new Date(r.date).getTime() < NEW_DAYS * DAY_MS;

  return (
    <>
      <PageHeader
        title="Ressources pédagogiques"
        subtitle="Arborescence spécialité → niveau → module · contrôle d’accès serveur (RBAC) et versionnement des fichiers."
        actions={
          canUpload ? (
            <Button
              variant="contained"
              startIcon={<AddIcon />}
              onClick={() => {
                setQueue([]);
                setQueueTotal(0);
                loadIntoDialog(null);
                setUploadOpen(true);
              }}
            >
              {tr('Déposer une ressource')}
            </Button>
          ) : canRemind ? (
            <Button variant="contained" color="success" startIcon={<SendIcon />} onClick={() => setRemindOpen(true)}>
              {tr('Relancer les enseignants sans ressources')}
            </Button>
          ) : undefined
        }
      />
      {canRemind && (
        <TeacherRemindersDialog open={remindOpen} kind="ressources" onClose={() => setRemindOpen(false)} onSent={setSnackbar} />
      )}

      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '320px minmax(0, 1fr)' }, gap: 2, alignItems: 'start' }}>
        {/* Arborescence : collante sur grand écran, repliable sur mobile */}
        {desktop ? (
          <Stack
            spacing={2}
            sx={{ position: 'sticky', top: 80, maxHeight: 'calc(100vh - 96px)', overflowY: 'auto', pb: 1 }}
            className="no-scrollbar"
          >
            <Card>
              <CardContent>
                <Typography variant="h3" gutterBottom>
                  {tr('Arborescence des modules')}
                </Typography>
                {catalog ? treeList : <Skeleton variant="rounded" height={220} />}
                {moduleInfo && <Divider sx={{ my: 2 }} />}
                {moduleInfo}
              </CardContent>
            </Card>
            {ceilCard}
          </Stack>
        ) : (
          <Accordion expanded={treeOpen} onChange={(_e, open) => setTreeOpen(open)} disableGutters>
            <AccordionSummary expandIcon={<ExpandMoreIcon />}>
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                  {tr('Module')}
                </Typography>
                <Typography fontWeight={600} noWrap>
                  {selectedModule ? `${selectedModule.id} — ${selectedModule.intitule}` : tr('Choisir un module')}
                </Typography>
              </Box>
            </AccordionSummary>
            <AccordionDetails>
              {treeList}
              {moduleInfo && <Divider sx={{ my: 2 }} />}
              {moduleInfo}
            </AccordionDetails>
          </Accordion>
        )}

        <Box sx={{ minWidth: 0 }}>
          {/* Barre d'outils */}
          <Card sx={{ mb: 2 }}>
            <CardContent sx={{ p: { xs: 1.5, sm: 2 }, '&:last-child': { pb: { xs: 1.5, sm: 2 } } }}>
              <Stack spacing={1.5}>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                  <TextField
                    size="small"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={tr('Rechercher un titre ou un auteur')}
                    inputProps={{ 'aria-label': tr('Rechercher un titre ou un auteur') }}
                    sx={{ flex: 1 }}
                    InputProps={{
                      startAdornment: (
                        <InputAdornment position="start">
                          <SearchIcon fontSize="small" />
                        </InputAdornment>
                      ),
                    }}
                  />
                  <TextField
                    select
                    size="small"
                    label={tr('Trier')}
                    value={onlyRecents ? 'recent' : sort}
                    disabled={onlyRecents}
                    onChange={(e) => setSort(e.target.value as SortKey)}
                    sx={{ minWidth: 180 }}
                  >
                    {(Object.keys(SORT_LABELS) as SortKey[]).map((key) => (
                      <MenuItem key={key} value={key}>
                        {tr(SORT_LABELS[key])}
                      </MenuItem>
                    ))}
                  </TextField>
                </Stack>
                <Stack
                  direction="row"
                  spacing={1}
                  useFlexGap
                  flexWrap="wrap"
                  role="group"
                  aria-label={tr('Filtres')}
                >
                  {filterChip(tr('Tous'), typeFilter === 'all', () => setTypeFilter('all'))}
                  {(Object.keys(TYPE_LABELS) as ResourceType[]).map((type) => (
                    <Box key={type}>{filterChip(tr(TYPE_LABELS[type]), typeFilter === type, () => setTypeFilter(type))}</Box>
                  ))}
                  <Divider orientation="vertical" flexItem sx={{ mx: 0.5 }} />
                  {filterChip(tr('Favoris'), onlyFavorites, () => setOnlyFavorites((v) => !v), <StarBorderIcon fontSize="small" />)}
                  {filterChip(tr('Récents'), onlyRecents, () => setOnlyRecents((v) => !v), <HistoryIcon fontSize="small" />)}
                </Stack>
                <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1}>
                  <Typography variant="body2" color="text.secondary" aria-live="polite">
                    {loading ? tr('Chargement') : `${visible.length} ${tr('résultat(s)')}`}
                    {!loading && selectedModule ? ` · ${selectedModule.intitule}` : ''}
                  </Typography>
                  {filtersActive && (
                    <Button size="small" onClick={resetFilters}>
                      {tr('Réinitialiser')}
                    </Button>
                  )}
                </Stack>
              </Stack>
            </CardContent>
          </Card>

          {/* Zone de dépôt (enseignant du module) */}
          {canUpload && (
            <Box
              role="button"
              tabIndex={0}
              aria-label={tr('Déposer des fichiers : glisser-déposer ou cliquer pour choisir')}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={onDrop}
              sx={{
                mb: 2,
                px: 2,
                py: 2.5,
                border: `2px dashed ${dragOver ? brand.navy : brand.borderStrong}`,
                borderRadius: 1,
                backgroundColor: dragOver ? alpha(brand.navy, 0.05) : 'background.paper',
                cursor: 'pointer',
                textAlign: 'center',
                transition: 'background-color 120ms ease, border-color 120ms ease',
                '&:focus-visible': { outline: `2px solid ${alpha(brand.azure, 0.7)}`, outlineOffset: 2 },
              }}
            >
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems="center" justifyContent="center">
                <CloudUploadOutlinedIcon sx={{ color: 'text.secondary' }} aria-hidden />
                <Box>
                  <Typography fontWeight={600} variant="body2">
                    {tr('Glissez vos fichiers ici ou cliquez pour choisir')}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {tr('PDF, PPT, MP4, DOC, TXT — 25 Mo max. par fichier · plusieurs fichiers déposés l’un après l’autre')}
                  </Typography>
                </Box>
              </Stack>
              <input
                ref={fileInputRef}
                hidden
                multiple
                type="file"
                accept={ACCEPT_ATTR}
                onChange={(e) => {
                  startQueue(Array.from(e.target.files || []));
                  e.target.value = '';
                }}
              />
            </Box>
          )}

          {/* Liste */}
          {loading || (crossModule && (crossLoading || crossResources === null)) ? (
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' }, gap: 2 }} aria-busy="true">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} variant="rounded" height={190} />
              ))}
            </Box>
          ) : !crossModule && resources.length === 0 ? (
            <EmptyState
              icon={<FolderOffOutlinedIcon />}
              title={tr('Aucune ressource pour ce module')}
              description={
                canUpload
                  ? tr('Déposez un premier support de cours : il sera visible immédiatement par les étudiants autorisés.')
                  : tr('Les ressources apparaîtront ici dès que l’enseignant les aura déposées. Certaines peuvent être limitées à un groupe.')
              }
              action={
                canUpload ? (
                  <Button variant="contained" startIcon={<UploadFileIcon />} onClick={() => fileInputRef.current?.click()}>
                    {tr('Déposer une ressource')}
                  </Button>
                ) : undefined
              }
            />
          ) : visible.length === 0 ? (
            <EmptyState
              compact
              icon={<SearchOffIcon />}
              title={tr('Aucun résultat')}
              description={
                onlyFavorites
                  ? tr('Aucun favori pour le moment. Utilisez l’étoile pour en ajouter.')
                  : onlyRecents
                  ? tr('Aucune ressource consultée récemment.')
                  : tr('Modifiez la recherche ou les filtres.')
              }
              action={<Button onClick={resetFilters}>{tr('Réinitialiser')}</Button>}
            />
          ) : (
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' }, gap: 2 }}>
              {visible.map((resource) => {
                const favorite = favoriteIds.has(resource.id);
                const canVersion = role === 'A2' && (claims?.moduleIds || []).includes(resource.moduleId);
                return (
                  <Card key={resource.id} component="article" aria-labelledby={`res-${resource.id}`}>
                    <CardContent sx={{ display: 'flex', flexDirection: 'column', gap: 1.25, height: '100%' }}>
                      <Stack direction="row" spacing={1.5} alignItems="flex-start">
                        <Box
                          aria-hidden
                          sx={{
                            width: 40,
                            height: 40,
                            borderRadius: 1,
                            display: 'grid',
                            placeItems: 'center',
                            flexShrink: 0,
                            backgroundColor: alpha(brand.navy, 0.06),
                            color: brand.navy,
                          }}
                        >
                          {fileIcon(resource.fichierNom)}
                        </Box>
                        <Box sx={{ minWidth: 0, flex: 1 }}>
                          <Typography id={`res-${resource.id}`} variant="h3" sx={{ overflowWrap: 'anywhere' }}>
                            {resource.intitule}
                          </Typography>
                          {crossModule && (
                            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontWeight: 600 }}>
                              {moduleLabel(resource.moduleId)}
                            </Typography>
                          )}
                          <Typography variant="caption" color="text.secondary">
                            v{resource.currentVersion} · {formatSize(resource.taille)} · {new Date(resource.date).toLocaleDateString(locale)}
                          </Typography>
                        </Box>
                        <Tooltip title={tr(favorite ? 'Retirer des favoris' : 'Ajouter aux favoris')}>
                          <IconButton
                            onClick={() => onToggleFavorite(resource)}
                            aria-pressed={favorite}
                            aria-label={`${tr(favorite ? 'Retirer des favoris' : 'Ajouter aux favoris')} — ${resource.intitule}`}
                            size="small"
                            sx={{ color: favorite ? brand.amber : 'text.secondary', mt: -0.5 }}
                          >
                            {favorite ? <StarIcon /> : <StarBorderIcon />}
                          </IconButton>
                        </Tooltip>
                      </Stack>
                      <Typography variant="body2" color="text.secondary">
                        {resource.auteurNom}
                      </Typography>
                      <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                        <Chip label={tr(TYPE_LABELS[resource.type])} size="small" variant="outlined" />
                        {isNew(resource) && (
                          <Chip label={tr('Nouveau')} size="small" sx={{ backgroundColor: brand.azureSoft, color: brand.azureDark }} />
                        )}
                        {recentIds.has(resource.id) && (
                          <Chip label={tr('Vu récemment')} size="small" sx={{ backgroundColor: alpha(brand.navy, 0.06), color: brand.navy }} />
                        )}
                        <Chip
                          label={resource.audienceGroupeId ? `${tr('Groupe')} ${resource.audienceGroupeId}` : tr('Tous les groupes du module')}
                          size="small"
                          variant="outlined"
                        />
                        <Chip label={`${resource.telechargements || 0} ${tr('téléchargement(s)')}`} size="small" variant="outlined" />
                      </Stack>
                      <Box sx={{ flex: 1 }} />
                      <Divider />
                      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                        <Button size="small" variant="contained" startIcon={<VisibilityOutlinedIcon />} onClick={() => setPreview(resource)}>
                          {tr('Aperçu')}
                        </Button>
                        <Button size="small" variant="outlined" startIcon={<DownloadIcon />} onClick={() => void download(resource)}>
                          {tr('Télécharger')}
                        </Button>
                        <Button size="small" startIcon={<HistoryIcon />} onClick={() => void openDetail(resource)}>
                          {tr('Versions')}
                        </Button>
                        {canVersion && (
                          <Button size="small" startIcon={<UploadFileIcon />} onClick={() => setVersionTarget(resource)}>
                            {tr('Nouvelle version')}
                          </Button>
                        )}
                      </Stack>
                    </CardContent>
                  </Card>
                );
              })}
            </Box>
          )}

          {!desktop && <Box sx={{ mt: 2 }}>{ceilCard}</Box>}

          {seesStats && resources.length > 0 && (
            <Accordion sx={{ mt: 3 }} disableGutters slotProps={{ transition: { unmountOnExit: true } }}>
              <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                <Typography fontWeight={700}>{tr('Statistiques du module')}</Typography>
              </AccordionSummary>
              <AccordionDetails>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                  {resources.length} {tr('ressource(s)')} · {totalDownloads} {tr('téléchargement(s) cumulés')}
                </Typography>
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1.45fr) minmax(0, 1fr)' }, gap: 2 }}>
                  <Card>
                    <CardContent>
                      <ChartHeader
                        title={tr('Téléchargements par ressource')}
                        subtitle={tr('Ressources du module, classées par téléchargements.')}
                      />
                      <HorizontalBarChart data={downloadBars} />
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent>
                      <ChartHeader title={tr('Types de ressources')} subtitle={tr('Répartition du module sélectionné.')} />
                      <DonutChart
                        segments={typeSegments}
                        size={138}
                        thickness={15}
                        stacked
                        centerValue={resources.length}
                        centerLabel={tr('ressources')}
                      />
                    </CardContent>
                  </Card>
                </Box>
              </AccordionDetails>
            </Accordion>
          )}

          <Accordion sx={{ mt: 2 }} disableGutters>
            <AccordionSummary expandIcon={<ExpandMoreIcon />}>
              <Typography fontWeight={700}>{tr('Contrôle d’accès direct (démonstration)')}</Typography>
            </AccordionSummary>
            <AccordionDetails>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                {tr('Testez l’accès à une ressource par son identifiant, comme le ferait un autre profil. Le serveur vérifie les claims Supabase, pas seulement l’interface.')}
              </Typography>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                <TextField
                  size="small"
                  label={tr('Identifiant de ressource')}
                  value={directId}
                  onChange={(event) => setDirectId(event.target.value)}
                  fullWidth
                />
                <Button variant="outlined" onClick={() => void testDirectAccess()}>
                  {tr('Tester')}
                </Button>
              </Stack>
              {directError && <Alert severity="error" sx={{ mt: 2 }}>{directError}</Alert>}
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
                {tr('Exemples')} : RESS-M1-BIB-1 (M1) · RESS-M2-TD-G1 (M2, {tr('groupe')} G1).
              </Typography>
            </AccordionDetails>
          </Accordion>
        </Box>
      </Box>

      {/* Aperçu intégré */}
      <Dialog
        open={Boolean(preview)}
        onClose={() => setPreview(null)}
        fullWidth
        maxWidth="md"
        fullScreen={fullScreenDialog}
        aria-labelledby="preview-title"
      >
        {preview && (
          <>
            <DialogTitle id="preview-title" sx={{ pr: 7 }}>
              {preview.intitule}
              <IconButton
                onClick={() => setPreview(null)}
                aria-label={tr('Fermer')}
                sx={{ position: 'absolute', insetInlineEnd: 12, top: 12 }}
              >
                <CloseIcon />
              </IconButton>
            </DialogTitle>
            <DialogContent dividers>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                {preview.auteurNom} · {preview.moduleIntitule || preview.moduleId} · v{preview.currentVersion} ·{' '}
                {new Date(preview.date).toLocaleDateString(locale)} · {formatSize(preview.taille)}
              </Typography>
              <FilePreview
                path={`/resources/${preview.id}/download`}
                filename={preview.fichierNom}
                mimeType={preview.mime}
                height={fullScreenDialog ? 'calc(100vh - 260px)' : 560}
                onLoaded={() => {
                  markRecent(preview.id);
                  void loadResources(true);
                }}
                onDownloaded={() => {
                  markRecent(preview.id);
                  void loadResources(true);
                }}
              />
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setPreview(null)}>{tr('Fermer')}</Button>
            </DialogActions>
          </>
        )}
      </Dialog>

      {/* Dépôt (pré-rempli depuis la zone de dépôt) */}
      <Dialog open={uploadOpen} onClose={() => !submitting && closeUpload()} fullWidth maxWidth="sm" fullScreen={fullScreenDialog}>
        <DialogTitle>
          {tr('Déposer une ressource')} — {selectedModule?.intitule}
          {queueTotal > 1 && (
            <Typography variant="body2" color="text.secondary" component="span" sx={{ display: 'block' }} aria-live="polite">
              {tr('Fichier')} {queueTotal - queue.length + 1} / {queueTotal}
            </Typography>
          )}
        </DialogTitle>
        <DialogContent>
          <Stack component="form" spacing={2} onSubmit={submitUpload} sx={{ mt: 1 }}>
            <TextField
              select
              label={tr('Type')}
              value={uploadType}
              onChange={(event) => setUploadType(event.target.value as ResourceType)}
              fullWidth
            >
              {(Object.keys(TYPE_LABELS) as ResourceType[]).map((value) => (
                <MenuItem key={value} value={value}>
                  {tr(TYPE_LABELS[value])}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label={tr('Intitulé')}
              value={uploadTitle}
              onChange={(event) => setUploadTitle(event.target.value)}
              placeholder={tr('Ex. Chapitre 3 — complexité')}
              fullWidth
            />
            <TextField
              select
              label={tr('Audience')}
              value={audienceGroupeId}
              onChange={(event) => setAudienceGroupeId(event.target.value)}
              fullWidth
            >
              <MenuItem value="">{tr('Tous les groupes du module')}</MenuItem>
              {eligibleGroups.map((group) => (
                <MenuItem key={group.id} value={group.id}>
                  {group.libelle}
                </MenuItem>
              ))}
            </TextField>
            <Button variant="outlined" component="label" startIcon={<UploadFileIcon />} sx={{ justifyContent: 'flex-start', overflowWrap: 'anywhere' }}>
              {file ? file.name : tr('Choisir un fichier (PDF, PPT, MP4, DOC, TXT — 25 Mo max.)')}
              <input
                hidden
                type="file"
                accept={ACCEPT_ATTR}
                onChange={(event) => {
                  const next = event.target.files?.[0] || null;
                  setFile(next);
                  if (next && !uploadTitle) setUploadTitle(titleFromFile(next.name));
                }}
              />
            </Button>
            <Typography variant="caption" color="text.secondary">
              {tr('Le fichier est renommé avec un UUID et stocké dans un bucket Supabase Storage privé.')}
            </Typography>
            <DialogActions sx={{ px: 0, flexWrap: 'wrap', gap: 1 }}>
              <Button onClick={closeUpload} disabled={submitting}>
                {tr('Annuler')}
              </Button>
              {queue.length > 1 && (
                <Button onClick={advanceQueue} disabled={submitting}>
                  {tr('Ignorer ce fichier')}
                </Button>
              )}
              <Button type="submit" variant="contained" disabled={!file || submitting} startIcon={submitting ? <CircularProgress size={16} /> : undefined}>
                {submitting ? tr('Dépôt…') : tr('Déposer')}
              </Button>
            </DialogActions>
          </Stack>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(versionTarget)} onClose={() => setVersionTarget(null)} fullWidth maxWidth="sm">
        <DialogTitle>
          {tr('Nouvelle version')} — {versionTarget?.intitule}
        </DialogTitle>
        <DialogContent>
          <Stack component="form" spacing={2} onSubmit={submitVersion} sx={{ mt: 1 }}>
            <Alert severity="info">
              {tr('La version actuelle reste accessible dans l’historique. Les liens de téléchargement pointent vers la version courante.')}
            </Alert>
            <Button variant="outlined" component="label" startIcon={<UploadFileIcon />}>
              {versionFile ? versionFile.name : tr('Choisir le nouveau fichier')}
              <input hidden type="file" accept={ACCEPT_ATTR} onChange={(event) => setVersionFile(event.target.files?.[0] || null)} />
            </Button>
            <TextField
              label={tr('Commentaire de version')}
              value={versionComment}
              onChange={(event) => setVersionComment(event.target.value)}
              fullWidth
            />
            <DialogActions sx={{ px: 0 }}>
              <Button onClick={() => setVersionTarget(null)} disabled={submitting}>
                {tr('Annuler')}
              </Button>
              <Button type="submit" variant="contained" disabled={!versionFile || submitting}>
                {submitting ? tr('Envoi…') : tr('Publier la version')}
              </Button>
            </DialogActions>
          </Stack>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(detail) || detailLoading} onClose={() => setDetail(null)} fullWidth maxWidth="sm">
        <DialogTitle>{tr('Historique des versions')}</DialogTitle>
        <DialogContent>
          {detailLoading ? (
            <CircularProgress />
          ) : (
            <Stack spacing={2} sx={{ mt: 1 }}>
              {detail?.resource && (
                <Box>
                  <Typography variant="h3">{detail.resource.intitule}</Typography>
                  <Typography color="text.secondary">
                    {detail.resource.moduleIntitule} · {tr('version courante')} v{detail.resource.currentVersion}
                  </Typography>
                </Box>
              )}
              {detail?.versions.map((version) => (
                <Card key={version.id} variant="outlined">
                  <CardContent>
                    <Stack direction="row" justifyContent="space-between" spacing={1}>
                      <Box sx={{ minWidth: 0 }}>
                        <Typography fontWeight={700} sx={{ overflowWrap: 'anywhere' }}>
                          v{version.version} · {version.fichierNom}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {version.auteurNom} · {new Date(version.date).toLocaleDateString(locale)} · {formatSize(version.taille)}
                        </Typography>
                        {version.commentaire && (
                          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                            {version.commentaire}
                          </Typography>
                        )}
                      </Box>
                      <Button size="small" startIcon={<DownloadIcon />} onClick={() => detail && void download(detail.resource, version.id)}>
                        {tr('Télécharger')}
                      </Button>
                    </Stack>
                  </CardContent>
                </Card>
              ))}
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDetail(null)}>{tr('Fermer')}</Button>
        </DialogActions>
      </Dialog>

      <Snackbar open={Boolean(snackbar)} autoHideDuration={5000} onClose={() => setSnackbar(null)} message={snackbar || ''} />
    </>
  );
}
