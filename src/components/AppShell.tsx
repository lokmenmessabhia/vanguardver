import { useState, type ReactElement } from 'react';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import AppBar from '@mui/material/AppBar';
import Avatar from '@mui/material/Avatar';
import Button from '@mui/material/Button';
import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Toolbar from '@mui/material/Toolbar';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { alpha, useTheme } from '@mui/material/styles';
import DashboardIcon from '@mui/icons-material/Dashboard';
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import FactCheckIcon from '@mui/icons-material/FactCheck';
import FolderOpenIcon from '@mui/icons-material/FolderOpen';
import LogoutIcon from '@mui/icons-material/Logout';
import MenuIcon from '@mui/icons-material/Menu';
import SecurityIcon from '@mui/icons-material/Security';
import TuneIcon from '@mui/icons-material/Tune';
import EventAvailableIcon from '@mui/icons-material/EventAvailable';
import AssignmentIndIcon from '@mui/icons-material/AssignmentInd';
import EventNoteIcon from '@mui/icons-material/EventNote';
import PersonOffIcon from '@mui/icons-material/PersonOff';
import SchoolIcon from '@mui/icons-material/School';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import InsightsIcon from '@mui/icons-material/Insights';
import WorkHistoryIcon from '@mui/icons-material/WorkHistory';
import MoreHorizIcon from '@mui/icons-material/MoreHoriz';
import SupervisorAccountIcon from '@mui/icons-material/SupervisorAccount';
import SwapHorizIcon from '@mui/icons-material/SwapHoriz';
import BadgeOutlinedIcon from '@mui/icons-material/BadgeOutlined';
import BottomNavigation from '@mui/material/BottomNavigation';
import BottomNavigationAction from '@mui/material/BottomNavigationAction';
import Paper from '@mui/material/Paper';
import ListSubheader from '@mui/material/ListSubheader';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import { Link as RouterLink, Outlet, useLocation } from 'react-router-dom';
import { DELEGATION_SCOPE_LABELS, type Role } from '../../shared/types';
import { useAuth } from '../auth/AuthProvider';
import { useI18n, type Lang } from '../i18n';
import { brand, fonts } from '../theme';
import { BrandLogo } from './Brand';
import { readJson, writeJson } from '../utils/localStore';
import { NotificationBell } from './NotificationBell';
import { BrowserNotifPrompt } from './BrowserNotifications';
import { Copilot } from './Copilot';

const DRAWER_WIDTH = 264;
const DRAWER_COLLAPSED_WIDTH = 80;
const APPBAR_HEIGHT = 64;
const SIDEBAR_KEY = 'vanguard:sidebar-expanded';

export function AppShell() {
  const { profile, claims, role, signOut, delegation, delegationsRecues, switchDelegation } = useAuth();
  const { lang, setLang, t, tr } = useI18n();
  const theme = useTheme();
  const isRtl = lang === 'ar';
  // Keep the persistent sidebar on tablets and split-screen windows too. Below
  // `sm`, it becomes the slide-over drawer opened from the hamburger button.
  const desktop = useMediaQuery(theme.breakpoints.up('sm'));
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenu, setUserMenu] = useState<HTMLElement | null>(null);
  // Barre latérale : rail d'icônes ou menu complet, choisi avec un bouton dédié (mémorisé).
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    readJson(SIDEBAR_KEY, false, (value): value is boolean => typeof value === 'boolean'),
  );
  const toggleSidebar = () => {
    setSidebarOpen((open) => {
      writeJson(SIDEBAR_KEY, !open);
      return !open;
    });
  };
  const location = useLocation();
  const sidebarExpanded = !desktop || sidebarOpen;
  const drawerWidth = sidebarOpen ? DRAWER_WIDTH : DRAWER_COLLAPSED_WIDTH;
  const widthTransition = theme.transitions.create(['width', 'margin'], {
    duration: theme.transitions.duration.shorter,
  });
  type NavGroup = 'pilotage' | 'planning' | 'suivi' | 'gestion';
  const ALL: Role[] = ['A1', 'A2', 'A3', 'N1', 'N2', 'N3'];
  const MANAGERS: Role[] = ['N1', 'N2', 'N3'];
  interface NavItem { to: string; label: string; short: string; icon: ReactElement; roles: Role[]; group: NavGroup }
  const navAll: NavItem[] = [
    { to: '/', label: tr('Aujourd’hui'), short: tr('Aujourd’hui'), icon: <DashboardIcon />, roles: ALL, group: 'pilotage' },
    { to: '/statistiques', label: tr('Statistiques'), short: tr('Stats'), icon: <InsightsIcon />, roles: MANAGERS, group: 'pilotage' },
    { to: '/charges', label: tr('Charges des enseignants'), short: tr('Charges'), icon: <WorkHistoryIcon />, roles: MANAGERS, group: 'pilotage' },
    { to: '/emploi-du-temps', label: t.timetable, short: tr('EDT'), icon: <CalendarMonthIcon />, roles: ALL, group: 'planning' },
    { to: '/emd', label: tr('Examens (EMD)'), short: tr('EMD'), icon: <EventNoteIcon />, roles: ['A1', 'A2', 'N1', 'N2', 'N3'], group: 'planning' },
    { to: '/calendrier', label: tr('Calendrier universitaire'), short: tr('Calendrier'), icon: <EventAvailableIcon />, roles: ['A1', 'A2', 'A3'], group: 'planning' },
    { to: '/mes-absences', label: t.myAbsences, short: tr('Absences'), icon: <FactCheckIcon />, roles: ['A1'], group: 'suivi' },
    { to: '/justificatifs', label: t.justifications, short: tr('Justificatifs'), icon: <FactCheckIcon />, roles: MANAGERS, group: 'suivi' },
    { to: '/absences-enseignants', label: tr('Absences enseignants'), short: tr('Absences'), icon: <PersonOffIcon />, roles: ['A2', 'N1', 'N2', 'N3'], group: 'suivi' },
    { to: '/dettes', label: role === 'A1' ? tr('Mes dettes') : tr('Étudiants endettés'), short: tr('Dettes'), icon: <SchoolIcon />, roles: ['A1', 'N1', 'N2', 'N3'], group: 'suivi' },
    { to: '/ressources', label: t.resources, short: tr('Cours'), icon: <FolderOpenIcon />, roles: ['A1', 'A2', 'N1', 'N2', 'N3'], group: 'suivi' },
    { to: '/voeux', label: tr('Vœux & affectation'), short: tr('Vœux'), icon: <AssignmentIndIcon />, roles: ['A2', 'N1', 'N2', 'N3'], group: 'gestion' },
    { to: '/editions', label: tr('Éditions'), short: tr('Éditions'), icon: <PictureAsPdfIcon />, roles: ALL, group: 'gestion' },
    { to: '/parametres', label: tr('Paramètres'), short: tr('Réglages'), icon: <TuneIcon />, roles: MANAGERS, group: 'gestion' },
    { to: '/delegations', label: tr('Délégations'), short: tr('Délégations'), icon: <SupervisorAccountIcon />, roles: ['N1'], group: 'gestion' },
    { to: '/audit', label: t.audit, short: tr('Journal'), icon: <SecurityIcon />, roles: MANAGERS, group: 'gestion' },
  ];
  // Un adjoint ne gère pas les délégations (pas de sous-délégation).
  const nav = navAll.filter((item) => role && item.roles.includes(role) && !(delegation && item.to === '/delegations'));
  const roleLabel = delegation ? tr('Adjoint pédagogique') : role ? t.roles[role] : '';
  const GROUP_LABELS: Record<NavGroup, string> = {
    pilotage: tr('Pilotage'),
    planning: tr('Planning'),
    suivi: tr('Suivi'),
    gestion: tr('Gestion'),
  };
  const isActive = (to: string) => (to === '/' ? location.pathname === '/' : location.pathname.startsWith(to));
  // Barre du bas sur téléphone : les 4 écrans les plus utiles pour chaque profil, puis « Plus ».
  const BOTTOM: Record<Role, string[]> = {
    A1: ['/', '/emploi-du-temps', '/mes-absences', '/emd'],
    A2: ['/', '/emploi-du-temps', '/absences-enseignants', '/voeux'],
    A3: ['/', '/emploi-du-temps'],
    N1: ['/', '/statistiques', '/emploi-du-temps', '/justificatifs'],
    N2: ['/', '/statistiques', '/charges', '/justificatifs'],
    N3: ['/', '/statistiques', '/charges', '/emploi-du-temps'],
  };
  const bottomItems = role ? nav.filter((item) => BOTTOM[role].includes(item.to)) : [];
  const bottomValue = bottomItems.find((item) => isActive(item.to))?.to ?? (mobileOpen ? 'menu' : false);
  const displayName = profile?.nom || claims?.role || 'Utilisateur';
  const initials = displayName
    .split(' ')
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
  const accountLabel = [
    displayName,
    roleLabel,
    claims?.departement || '',
  ]
    .filter(Boolean)
    .join(' · ');

  const drawer = (
    <Box
      sx={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        color: '#fff',
        backgroundColor: brand.navyDeep,
      }}
    >
      <Box
        sx={{
          px: sidebarExpanded ? 2.5 : 1.25,
          py: 1,
          minHeight: APPBAR_HEIGHT,
          display: 'flex',
          alignItems: 'center',
          justifyContent: sidebarExpanded ? 'flex-start' : 'center',
        }}
      >
        <BrandLogo
          inverted
          showText={sidebarExpanded}
          size={sidebarExpanded ? 44 : 38}
        />
      </Box>
      <List sx={{ px: sidebarExpanded ? 1.25 : 1, py: 1, flex: 1, overflowY: 'auto', overflowX: 'hidden' }}>
        {nav.map((item, index) => {
          const active = isActive(item.to);
          const newGroup = index === 0 || nav[index - 1].group !== item.group;
          return (
            <Box key={item.to}>
            {newGroup && (sidebarExpanded ? (
              <ListSubheader
                disableSticky
                sx={{ bgcolor: 'transparent', color: alpha('#fff', 0.42), fontSize: '0.7rem', fontWeight: 600, lineHeight: '28px', mt: index ? 1 : 0, px: 1.75 }}
              >
                {GROUP_LABELS[item.group]}
              </ListSubheader>
            ) : index > 0 ? (
              <Divider sx={{ borderColor: alpha('#fff', 0.08), my: 1, mx: 1 }} />
            ) : null)}
            <Tooltip title={sidebarExpanded ? '' : item.label} placement={isRtl ? 'left' : 'right'} disableHoverListener={sidebarExpanded}>
            <ListItemButton
              component={RouterLink}
              to={item.to}
              selected={active}
              onClick={() => setMobileOpen(false)}
              aria-label={item.label}
              aria-current={active ? 'page' : undefined}
              sx={{
                position: 'relative',
                mb: 0.25,
                px: sidebarExpanded ? 1.75 : 0,
                py: 1,
                minHeight: 44,
                borderRadius: '6px',
                justifyContent: sidebarExpanded ? 'flex-start' : 'center',
                color: alpha('#fff', active ? 1 : 0.7),
                '& .MuiListItemIcon-root': {
                  color: alpha('#fff', active ? 0.95 : 0.55),
                  minWidth: sidebarExpanded ? 36 : 0,
                  justifyContent: 'center',
                },
                '& .MuiListItemText-primary': { fontWeight: active ? 600 : 500, fontSize: '0.88rem' },
                '&:hover': { backgroundColor: alpha('#fff', 0.06), color: '#fff' },
                '&:hover .MuiListItemIcon-root': { color: '#fff' },
                // Élément actif sur fond vert foncé : texte et icône blancs, voile blanc léger et
                // repère rouge du logo (jamais de vert sur vert).
                '&.Mui-selected, &.Mui-selected:hover': {
                  backgroundColor: alpha('#fff', 0.14),
                  color: '#fff',
                },
                '&.Mui-selected .MuiListItemIcon-root': { color: '#fff' },
                '&.Mui-selected:hover': { backgroundColor: alpha('#fff', 0.18) },
                ...(active && {
                  '&::before': {
                    content: '""',
                    position: 'absolute',
                    insetInlineStart: 0,
                    top: '18%',
                    bottom: '18%',
                    width: 3,
                    borderRadius: 2,
                    backgroundColor: brand.redBright,
                  },
                }),
              }}
            >
              <ListItemIcon>{item.icon}</ListItemIcon>
              {sidebarExpanded && <ListItemText primary={item.label} />}
            </ListItemButton>
            </Tooltip>
            </Box>
          );
        })}
      </List>
      {desktop && (
        <Box sx={{ px: sidebarExpanded ? 1.25 : 1, pb: 1 }}>
          <Tooltip title={sidebarExpanded ? '' : t.expandSidebar} placement={isRtl ? 'left' : 'right'}>
            <ListItemButton
              onClick={toggleSidebar}
              aria-expanded={sidebarOpen}
              aria-controls="app-sidebar"
              aria-label={sidebarOpen ? t.collapseSidebar : t.expandSidebar}
              sx={{
                minHeight: 40,
                borderRadius: '6px',
                px: sidebarExpanded ? 1.75 : 0,
                justifyContent: sidebarExpanded ? 'flex-start' : 'center',
                color: alpha('#fff', 0.7),
                '& .MuiListItemIcon-root': { color: alpha('#fff', 0.6), minWidth: sidebarExpanded ? 36 : 0, justifyContent: 'center' },
                '&:hover': { backgroundColor: alpha('#fff', 0.06), color: '#fff' },
                '&:hover .MuiListItemIcon-root': { color: '#fff' },
                '&:focus-visible': { outline: `2px solid ${alpha('#fff', 0.7)}`, outlineOffset: -2 },
              }}
            >
              <ListItemIcon>
                {sidebarOpen !== isRtl ? <ChevronLeftIcon /> : <ChevronRightIcon />}
              </ListItemIcon>
              {sidebarExpanded && (
                <ListItemText primary={t.collapseSidebar} primaryTypographyProps={{ fontSize: '0.84rem', fontWeight: 500 }} />
              )}
            </ListItemButton>
          </Tooltip>
        </Box>
      )}
      <Box
        sx={{
          borderTop: `1px solid ${alpha('#fff', 0.08)}`,
          px: sidebarExpanded ? 2.25 : 1,
          py: 1.75,
        }}
      >
        <Box
          sx={{
            display: 'flex',
            flexDirection: sidebarExpanded ? 'row' : 'column',
            alignItems: 'center',
            gap: sidebarExpanded ? 1.25 : 0.75,
            minWidth: 0,
          }}
        >
          <Tooltip
            title={sidebarExpanded ? '' : accountLabel}
            placement={isRtl ? 'left' : 'right'}
            arrow
            disableHoverListener={sidebarExpanded}
          >
            <Avatar
              sx={{
                width: 34,
                height: 34,
                fontSize: 12,
                bgcolor: alpha('#fff', 0.12),
                color: '#fff',
              }}
            >
              {initials}
            </Avatar>
          </Tooltip>
          {sidebarExpanded && (
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Typography sx={{ fontWeight: 600, fontSize: '0.84rem', lineHeight: 1.25 }} noWrap>
                {displayName}
              </Typography>
              <Typography
                variant="caption"
                sx={{ color: alpha('#fff', 0.55), display: 'block', lineHeight: 1.3 }}
                noWrap
              >
                {roleLabel}
                {claims?.departement ? ` · ${claims.departement}` : ''}
              </Typography>
            </Box>
          )}
          <Tooltip title={t.signOut} placement={sidebarExpanded ? 'top' : isRtl ? 'left' : 'right'}>
            <IconButton
              size="small"
              onClick={() => void signOut()}
              aria-label={t.signOut}
              sx={{ color: alpha('#fff', 0.65), '&:hover': { color: '#fff', backgroundColor: alpha('#fff', 0.08) } }}
            >
              <LogoutIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </Box>
        {sidebarExpanded && (
          <Typography
            variant="caption"
            sx={{ display: 'block', mt: 1.25, color: alpha('#fff', 0.3), fontSize: '0.65rem' }}
          >
            UBMA · UNISOL — R2 Pédagogie
          </Typography>
        )}
      </Box>
    </Box>
  );

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh', backgroundColor: 'background.default' }}>
      <AppBar
        position="fixed"
        color="inherit"
        className="no-print"
        sx={{
          zIndex: theme.zIndex.drawer + 1,
          borderBottom: `1px solid ${brand.border}`,
          width: { sm: `calc(100% - ${drawerWidth}px)` },
          marginInlineStart: { sm: `${drawerWidth}px` },
          transition: widthTransition,
        }}
      >
        <Toolbar sx={{ gap: 1 }}>
          {!desktop && (
            <IconButton
              edge="start"
              onClick={() => setMobileOpen(true)}
              aria-label={tr('Ouvrir le menu')}
              sx={{ mr: 0.5, color: 'text.primary' }}
            >
              <MenuIcon />
            </IconButton>
          )}
          <Box sx={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 1.5 }}>
            {!desktop && (
              <Box
                component="img"
                src="/logo-ubma.png"
                alt="Logo Université Badji Mokhtar Annaba"
                sx={{ height: 28, width: 'auto', display: 'block' }}
              />
            )}
            <Box sx={{ minWidth: 0 }}>
              <Typography
                sx={{
                  fontFamily: fonts.display,
                  fontWeight: 600,
                  fontSize: { xs: '0.95rem', sm: '1.02rem' },
                  letterSpacing: '-0.01em',
                  lineHeight: 1.25,
                }}
                noWrap
              >
                PUI · R2 Pédagogie
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', lineHeight: 1.2 }} noWrap>
                UBMA · UNISOL
              </Typography>
            </Box>
          </Box>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={lang}
            onChange={(_e, next: Lang | null) => next && setLang(next)}
            sx={{
              mr: 0.5,
              display: { xs: 'none', sm: 'inline-flex' },
              '& .MuiToggleButton-root': { minHeight: 32, px: 1.25, fontSize: '0.75rem' },
            }}
            aria-label={tr('Langue')}
          >
            <ToggleButton value="fr">FR</ToggleButton>
            <ToggleButton value="en">EN</ToggleButton>
            <ToggleButton value="ar">AR</ToggleButton>
          </ToggleButtonGroup>
          {!delegation && delegationsRecues.length > 0 && (
            <Tooltip title={`${tr('Agir pour le compte de')} ${delegationsRecues[0].delegantNom}`}>
              <Button
                size="small"
                variant="outlined"
                startIcon={<SupervisorAccountIcon />}
                onClick={() => switchDelegation(delegationsRecues[0].id)}
                sx={{ display: { xs: 'none', md: 'inline-flex' }, whiteSpace: 'nowrap' }}
              >
                {tr('Mode adjoint')}
              </Button>
            </Tooltip>
          )}
          <Copilot />
          <NotificationBell />
          <IconButton
            onClick={(event) => setUserMenu(event.currentTarget)}
            aria-label={tr('Compte')}
            sx={{ p: 0.5 }}
          >
            <Avatar
              sx={{
                width: 34,
                height: 34,
                fontSize: 12,
                bgcolor: brand.navy,
                color: '#fff',
              }}
            >
              {initials}
            </Avatar>
          </IconButton>
          <Menu anchorEl={userMenu} open={Boolean(userMenu)} onClose={() => setUserMenu(null)}>
            <MenuItem disabled sx={{ opacity: 1 }}>
              <Box>
                <Typography fontWeight={700}>{displayName}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {roleLabel}
                </Typography>
              </Box>
            </MenuItem>
            <Divider />
            {delegation && (
              <MenuItem
                onClick={() => {
                  setUserMenu(null);
                  switchDelegation(null);
                }}
              >
                <SwapHorizIcon fontSize="small" sx={{ mr: 1 }} />
                {tr('Revenir à mon compte enseignant')}
              </MenuItem>
            )}
            {!delegation &&
              delegationsRecues.map((d) => (
                <MenuItem
                  key={d.id}
                  onClick={() => {
                    setUserMenu(null);
                    switchDelegation(d.id);
                  }}
                >
                  <SupervisorAccountIcon fontSize="small" sx={{ mr: 1 }} />
                  {tr('Agir en tant qu’adjoint')} · {d.departement}
                </MenuItem>
              ))}
            {(delegation || delegationsRecues.length > 0) && <Divider />}
            {role && role !== 'A3' && (
              <MenuItem component={RouterLink} to="/profil-academique" onClick={() => setUserMenu(null)}>
                <BadgeOutlinedIcon fontSize="small" sx={{ marginInlineEnd: 1 }} />
                {tr('Mon profil académique')}
              </MenuItem>
            )}
            <MenuItem disableRipple sx={{ display: { xs: 'flex', sm: 'none' }, gap: 1 }}>
              {(['fr', 'en', 'ar'] as Lang[]).map((code) => (
                <Button key={code} size="small" variant={lang === code ? 'contained' : 'outlined'} onClick={() => setLang(code)} sx={{ minWidth: 48 }}>
                  {code.toUpperCase()}
                </Button>
              ))}
            </MenuItem>
            <MenuItem
              onClick={() => {
                setUserMenu(null);
                void signOut();
              }}
            >
              <LogoutIcon fontSize="small" sx={{ mr: 1 }} />
              {t.signOut}
            </MenuItem>
          </Menu>
        </Toolbar>
      </AppBar>

      <Box
        component="nav"
        id="app-sidebar"
        className="no-print"
        sx={{
          width: { sm: drawerWidth },
          flexShrink: { sm: 0 },
          transition: widthTransition,
        }}
      >
        {desktop ? (
          <Drawer
            variant="permanent"
            open
            anchor={isRtl ? 'right' : 'left'}
            sx={{
              '& .MuiDrawer-paper': {
                width: drawerWidth,
                transition: widthTransition,
                overflowX: 'hidden',
                boxSizing: 'border-box',
                top: 0,
                height: '100%',
                border: 'none',
                backgroundColor: brand.navyDeep,
                boxShadow: 'none',
              },
            }}
          >
            {drawer}
          </Drawer>
        ) : (
          <Drawer
            variant="temporary"
            open={mobileOpen}
            onClose={() => setMobileOpen(false)}
            anchor={isRtl ? 'right' : 'left'}
            ModalProps={{ keepMounted: true }}
            sx={{
              '& .MuiDrawer-paper': {
                width: DRAWER_WIDTH,
                border: 'none',
                background: brand.navyDeep,
              },
            }}
          >
            {drawer}
          </Drawer>
        )}
      </Box>

      <Box
        component="main"
        sx={{
          flexGrow: 1,
          p: { xs: 2, sm: 3, md: 4 },
          pb: { xs: 'calc(88px + env(safe-area-inset-bottom))', sm: 3, md: 4 },
          width: { sm: `calc(100% - ${drawerWidth}px)` },
          transition: widthTransition,
          mt: `${APPBAR_HEIGHT}px`,
          minWidth: 0,
        }}
      >
        <Box sx={{ maxWidth: 1560, mx: 'auto', width: '100%' }}>
          {delegation && (
            <Paper
              variant="outlined"
              className="no-print"
              role="status"
              sx={{
                mb: 2.5,
                p: { xs: 1.5, sm: 2 },
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 1.5,
                borderColor: brand.azure,
                backgroundColor: brand.azureSoft,
              }}
            >
              <SupervisorAccountIcon sx={{ color: brand.azure }} />
              <Box sx={{ flex: 1, minWidth: 220 }}>
                <Typography fontWeight={700}>
                  {tr('Mode adjoint')} · {tr('vous agissez pour le compte de')} {delegation.delegantNom}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {tr('Droits délégués')} : {delegation.perimetres.map((p) => tr(DELEGATION_SCOPE_LABELS[p])).join(' · ')}.{' '}
                  {tr('Chaque action est enregistrée à votre nom dans le journal.')}
                </Typography>
              </Box>
              <Button variant="outlined" startIcon={<SwapHorizIcon />} onClick={() => switchDelegation(null)}>
                {tr('Revenir à mon compte')}
              </Button>
            </Paper>
          )}
          <Outlet />
        </Box>
      </Box>

      <BrowserNotifPrompt />

      {!desktop && bottomItems.length > 0 && (
        <Paper
          className="no-print"
          elevation={8}
          component="nav"
          aria-label={tr('Navigation principale')}
          sx={{
            position: 'fixed',
            insetInline: 0,
            bottom: 0,
            zIndex: theme.zIndex.appBar,
            pb: 'env(safe-area-inset-bottom)',
            borderTop: `1px solid ${brand.border}`,
          }}
        >
          <BottomNavigation showLabels value={bottomValue} sx={{ height: 64 }}>
            {bottomItems.map((item) => (
              <BottomNavigationAction
                key={item.to}
                value={item.to}
                label={item.short}
                icon={item.icon}
                component={RouterLink}
                to={item.to}
                sx={{ minWidth: 0, px: 0.5, '& .MuiBottomNavigationAction-label': { fontSize: '0.72rem' } }}
              />
            ))}
            <BottomNavigationAction
              value="menu"
              label={tr('Plus')}
              icon={<MoreHorizIcon />}
              onClick={() => setMobileOpen(true)}
              sx={{ minWidth: 0, px: 0.5, '& .MuiBottomNavigationAction-label': { fontSize: '0.72rem' } }}
            />
          </BottomNavigation>
        </Paper>
      )}
    </Box>
  );
}
