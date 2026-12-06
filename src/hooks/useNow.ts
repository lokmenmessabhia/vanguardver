import { useEffect, useState } from 'react';

/** Date courante, rafraîchie toutes les `intervalMs` (30 s par défaut) pour les comptes à rebours. */
export function useNow(intervalMs = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}
