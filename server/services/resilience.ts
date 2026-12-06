import type { SystemResilienceStatus } from '../../shared/types.js';

const resilienceState: SystemResilienceStatus = {
  r13Degraded: false,
  progresDegraded: false,
};

const progresIdempotency = new Map<string, { payload: unknown; transmittedAt: string }>();

export function getResilienceStatus(): SystemResilienceStatus {
  return { ...resilienceState };
}

export function updateResilienceStatus(patch: Partial<SystemResilienceStatus>): SystemResilienceStatus {
  if (typeof patch.r13Degraded === 'boolean') {
    resilienceState.r13Degraded = patch.r13Degraded;
  }
  if (typeof patch.progresDegraded === 'boolean') {
    resilienceState.progresDegraded = patch.progresDegraded;
  }
  return getResilienceStatus();
}

export function recordProgresTransmission(
  key: string,
  payload: unknown,
): { duplicate: boolean; transmittedAt: string; degraded: boolean } {
  if (resilienceState.progresDegraded) {
    return {
      duplicate: false,
      transmittedAt: new Date().toISOString(),
      degraded: true,
    };
  }
  const existing = progresIdempotency.get(key);
  if (existing) {
    return {
      duplicate: true,
      transmittedAt: existing.transmittedAt,
      degraded: false,
    };
  }
  const transmittedAt = new Date().toISOString();
  progresIdempotency.set(key, { payload, transmittedAt });
  return { duplicate: false, transmittedAt, degraded: false };
}
