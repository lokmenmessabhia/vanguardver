import { useEffect, useState } from 'react';
import type { Notification } from '../../shared/types';
import { useAuth } from '../auth/AuthProvider';
import { mapNotificationRow, supabase } from '../supabase';
import { notifyInBrowser, syncBrowserNotifications } from '../push';

export function useNotifications() {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) {
      setNotifications([]);
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    // Appareil déjà autorisé : on le (ré)abonne aux notifications push pour cet utilisateur.
    void syncBrowserNotifications();

    supabase
      .from('notifications')
      .select('*')
      .eq('user_id', user.uid)
      .order('created_at', { ascending: false })
      .limit(30)
      .then(({ data }) => {
        if (!active) return;
        setNotifications((data || []).map((row) => mapNotificationRow(row)));
        setLoading(false);
      });

    const channel = supabase
      .channel(`notifications:${user.uid}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${user.uid}`,
        },
        (payload) => {
          if (!active) return;
          const next = mapNotificationRow(payload.new as Record<string, unknown>);
          setNotifications((prev) =>
            [next, ...prev.filter((item) => item.id !== next.id)].slice(0, 30),
          );
          notifyInBrowser(next);
        },
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${user.uid}`,
        },
        (payload) => {
          if (!active) return;
          const next = mapNotificationRow(payload.new as Record<string, unknown>);
          setNotifications((prev) =>
            prev.map((item) => (item.id === next.id ? next : item)),
          );
        },
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'notifications' },
        (payload) => {
          if (!active) return;
          const oldId = String((payload.old as Record<string, unknown>).id || '');
          if (!oldId) return;
          setNotifications((prev) => prev.filter((item) => item.id !== oldId));
        },
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [user]);

  const unread = notifications.filter((notification) => !notification.readAt).length;
  return { notifications, unread, loading };
}
