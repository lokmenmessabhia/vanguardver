import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AbsenceDashboard,
  ExclusionCandidate,
  ExclusionCase,
  Justification,
  RattrapageRequest,
  Role,
  VoeuCampaign,
} from '../../shared/types';
import { apiFetch } from '../api';
import { useAuth } from '../auth/AuthProvider';
import { useRealtimeTableSync } from './useRealtimeTableSync';

export interface TodayData {
  absences?: AbsenceDashboard;
  pendingJustifications?: Justification[];
  rattrapages?: RattrapageRequest[];
  campaigns?: VoeuCampaign[];
  exclusions?: { candidates: ExclusionCandidate[]; cases: ExclusionCase[] };
}

type Source = keyof TodayData;

const SOURCES: Record<Source, string> = {
  absences: '/me/absences',
  pendingJustifications: '/justifications?statut=en_attente',
  rattrapages: '/rattrapages',
  campaigns: '/voeux/campagnes',
  exclusions: '/exclusions',
};

/** Données lues par rôle : uniquement des GET sur des routes existantes. */
const BY_ROLE: Record<Role, Source[]> = {
  A1: ['absences'],
  A2: ['rattrapages'],
  A3: [],
  N1: ['pendingJustifications', 'rattrapages', 'campaigns', 'exclusions'],
  N2: ['pendingJustifications', 'exclusions'],
  N3: ['pendingJustifications'],
};

/**
 * Données du cockpit « Aujourd'hui » chargées en parallèle (Promise.allSettled) : une source en
 * erreur (droit délégué absent, service indisponible) n'empêche pas l'affichage des autres.
 */
export function useTodayData() {
  const { role, user } = useAuth();
  const [data, setData] = useState<TodayData>({});
  const [failed, setFailed] = useState<Source[]>([]);
  const [loading, setLoading] = useState(true);
  const requestRef = useRef(0);

  const load = useCallback(
    async (silent = false) => {
      if (!role || !user) return;
      const sources = BY_ROLE[role];
      const requestId = ++requestRef.current;
      if (!silent) setLoading(true);
      const results = await Promise.allSettled(sources.map((source) => apiFetch<unknown>(SOURCES[source])));
      if (requestId !== requestRef.current) return;
      const next: Record<string, unknown> = {};
      const errors: Source[] = [];
      results.forEach((result, index) => {
        if (result.status === 'fulfilled') next[sources[index]] = result.value;
        else errors.push(sources[index]);
      });
      setData(next as TodayData);
      setFailed(errors);
      setLoading(false);
    },
    [role, user],
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  useRealtimeTableSync(
    ['presences', 'justificatifs', 'seances', 'campagnes_voeux', 'audit_logs'],
    () => void load(true),
    Boolean(role && user && BY_ROLE[role].length),
    400,
  );

  return { data, failed, loading, reload: load };
}
