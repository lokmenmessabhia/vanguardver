import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Session } from '../../shared/types';
import { apiFetch } from '../api';
import { useAuth } from '../auth/AuthProvider';
import { SEMESTER } from '../constants';
import { supabase } from '../supabase';

export function useSessions() {
  const { claims, user, loading: authLoading } = useAuth();
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const refetchRef = useRef<(() => void) | null>(null);

  // Stable accessor: the ref is filled inside the fetch effect, so returning
  // `refetchRef.current` directly would hand consumers a stale `null`.
  const refetch = useCallback(() => {
    refetchRef.current?.();
  }, []);

  const scopeKey = useMemo(() => {
    if (!claims || !user) return '';
    return [
      claims.role,
      user.uid,
      claims.departement,
      claims.faculte,
      ...(claims.groupeIds || []),
    ].join('|');
  }, [claims, user]);

  useEffect(() => {
    if (authLoading) return;
    if (!claims || !user) {
      setSessions([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    if (claims.role === 'A1' && !(claims.groupeIds || []).length) {
      setSessions([]);
      setLoading(false);
      return;
    }

    let debounceTimer: number | undefined;

    const fetchSessions = async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const data = await apiFetch<Session[]>(
          `/sessions?semestre=${encodeURIComponent(SEMESTER)}`,
        );
        if (cancelled) return;
        setError(null);
        setSessions(data);
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Emploi du temps indisponible.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    refetchRef.current = () => {
      void fetchSessions(true);
    };

    void fetchSessions(false);

    const scheduleRefetch = () => {
      window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        void fetchSessions(true);
      }, 100);
    };

    // Unfiltered on table so INSERT, UPDATE, and DELETE all trigger live UI updates.
    const channel = supabase
      .channel(`seances:${SEMESTER}:${user.uid}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'seances' },
        scheduleRefetch,
      )
      .subscribe();

    return () => {
      cancelled = true;
      window.clearTimeout(debounceTimer);
      void supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, scopeKey]);

  return { sessions, loading, error, refetch };
}
