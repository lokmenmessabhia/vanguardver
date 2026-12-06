import { useEffect, useState } from 'react';
import type { Presence } from '../../shared/types';
import { mapPresenceRow, supabase } from '../supabase';

export function usePresences(seanceId: string | undefined) {
  const [presences, setPresences] = useState<Presence[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!seanceId) return;
    let active = true;
    setLoading(true);
    setError(null);

    supabase
      .from('presences')
      .select('*')
      .eq('seance_id', seanceId)
      .then(({ data, error: fetchError }) => {
        if (!active) return;
        if (fetchError) {
          setError(fetchError.message);
        } else {
          setPresences((data || []).map((row) => mapPresenceRow(row)));
        }
        setLoading(false);
      });

    const channel = supabase
      .channel(`presences:${seanceId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'presences',
          filter: `seance_id=eq.${seanceId}`,
        },
        (payload) => {
          if (!active) return;
          const next = mapPresenceRow(payload.new as Record<string, unknown>);
          setPresences((prev) =>
            prev.some((p) => p.id === next.id)
              ? prev.map((p) => (p.id === next.id ? next : p))
              : [...prev, next],
          );
        },
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'presences',
          filter: `seance_id=eq.${seanceId}`,
        },
        (payload) => {
          if (!active) return;
          const next = mapPresenceRow(payload.new as Record<string, unknown>);
          setPresences((prev) =>
            prev.some((p) => p.id === next.id)
              ? prev.map((p) => (p.id === next.id ? next : p))
              : [...prev, next],
          );
        },
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'presences' },
        (payload) => {
          if (!active) return;
          const oldId = String((payload.old as Record<string, unknown>).id || '');
          if (!oldId) return;
          setPresences((prev) => prev.filter((p) => p.id !== oldId));
        },
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [seanceId]);

  return { presences, loading, error };
}
