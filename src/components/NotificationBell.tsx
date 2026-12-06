import { useEffect, useState } from 'react';
import { setBrowserChannelEnabled } from '../push';
import Badge from '@mui/material/Badge';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Menu from '@mui/material/Menu';
import Typography from '@mui/material/Typography';
import NotificationsNoneIcon from '@mui/icons-material/NotificationsNone';
import { useNavigate } from 'react-router-dom';
import type { Notification } from '../../shared/types';
import { useNotifications } from '../hooks/useNotifications';
import { apiFetch } from '../api';
import { translateNotificationMessage } from '../utils/notificationText';
import { useI18n } from '../i18n';
import { BrowserNotifSettings } from './BrowserNotifications';
import { NotificationChannels } from './NotificationChannels';

function timeAgo(value: string, lang: 'fr' | 'en' | 'ar'): string {
  const date = new Date(value);
  const diff = Math.max(0, Date.now() - date.getTime());
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return lang === 'fr' ? 'à l’instant' : lang === 'en' ? 'just now' : 'الآن';
  if (minutes < 60) {
    if (lang === 'en') return `${minutes} min ago`;
    if (lang === 'ar') return `قبل ${minutes} د`;
    return `il y a ${minutes} min`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    if (lang === 'en') return `${hours} hr ago`;
    if (lang === 'ar') return `قبل ${hours} س`;
    return `il y a ${hours} h`;
  }
  const days = Math.floor(hours / 24);
  if (lang === 'en') return `${days} day${days === 1 ? '' : 's'} ago`;
  if (lang === 'ar') return `قبل ${days} يوم`;
  return `il y a ${days} j`;
}

export function NotificationBell() {
  // N-04 : applique tout de suite le choix « navigateur » de l'utilisateur.
  useEffect(() => {
    apiFetch<{ push: boolean }>('/notifications/preferences')
      .then((p) => setBrowserChannelEnabled(p.push))
      .catch(() => undefined);
  }, []);
  const { notifications, unread } = useNotifications();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const navigate = useNavigate();
  const { lang, tr } = useI18n();

  async function openNotification(notification: Notification) {
    setAnchorEl(null);
    if (!notification.readAt) {
      try {
        await apiFetch(`/notifications/${notification.id}/read`, { method: 'POST' });
      } catch {
        // The notification remains readable even if marking it read fails.
      }
    }
    if (notification.lien) navigate(notification.lien);
  }

  return (
    <>
      <IconButton
        color="inherit"
        aria-label={`${tr('Notifications')}${unread ? `, ${unread} ${tr('non lues')}` : ''}`}
        onClick={(event) => setAnchorEl(event.currentTarget)}
      >
        <Badge badgeContent={unread} color="error">
          <NotificationsNoneIcon />
        </Badge>
      </IconButton>
      <Menu
        anchorEl={anchorEl}
        open={Boolean(anchorEl)}
        onClose={() => setAnchorEl(null)}
        PaperProps={{ sx: { width: 380, maxWidth: 'calc(100vw - 24px)', maxHeight: '75vh' } }}
      >
        <Box sx={{ px: 2, py: 1.5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography variant="h3">{tr('Notifications')}</Typography>
            {unread > 0 && (
              <Button
                size="small"
                onClick={() => {
                  void apiFetch('/notifications/read-all', { method: 'POST' }).catch(() => undefined);
                }}
              >
                {tr('Tout marquer comme lu')}
              </Button>
            )}
          </Stack>
        </Box>
        <Divider />
        <NotificationChannels />
        <BrowserNotifSettings />
        <Divider />
        {notifications.length === 0 ? (
          <Box sx={{ p: 2 }}>
            <Typography color="text.secondary" variant="body2">
              {tr('Aucune notification.')}
            </Typography>
          </Box>
        ) : (
          <List dense disablePadding>
            {notifications.map((notification) => (
              <ListItemButton
                key={notification.id}
                onClick={() => openNotification(notification)}
                sx={{ alignItems: 'flex-start', bgcolor: notification.readAt ? 'transparent' : 'action.hover' }}
              >
                <ListItemText
                  primary={tr(notification.titre)}
                  secondary={`${translateNotificationMessage(notification.message, lang)} · ${timeAgo(notification.createdAt, lang)}`}
                  primaryTypographyProps={{ fontWeight: notification.readAt ? 500 : 700 }}
                  secondaryTypographyProps={{ sx: { mt: 0.5 } }}
                />
              </ListItemButton>
            ))}
          </List>
        )}
      </Menu>
    </>
  );
}
