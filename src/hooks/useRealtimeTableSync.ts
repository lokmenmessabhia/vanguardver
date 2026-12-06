import { useEffect, useId, useRef } from 'react';
import { supabase } from '../supabase';

export function useRealtimeTableSync(
  tables: readonly string[],
  onChange: () => void,
  enabled = true,
  /** Délai de regroupement des événements (un appel clôturé génère une rafale d'insertions). */
  delayMs = 120,
): void {
  const channelId = useId();
  const callbackRef = useRef(onChange);
  callbackRef.current = onChange;

  const tablesKey = tables.join(',');

  useEffect(() => {
    if (!enabled || !tablesKey) return;
    const tableList = tablesKey.split(',').filter(Boolean);
    let timer: number | undefined;

    const trigger = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        callbackRef.current();
      }, delayMs);
    };

    const channel = supabase.channel(`sync:${channelId}:${tablesKey}`);
    for (const table of tableList) {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table },
        trigger,
      );
    }
    channel.subscribe();

    return () => {
      window.clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [channelId, tablesKey, enabled, delayMs]);
}
