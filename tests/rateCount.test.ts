import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Presence, Session } from '../shared/types';
import { countModuleAbsences, moduleGroups } from '../server/rateCount';

const now = new Date('2026-12-05T12:00:00');
const session = (id: string, groupeId: string, extra: Partial<Session> = {}): Session =>
  ({ id, groupeId, moduleId: 'M7', type: 'TD', statut: 'publiee', jour: '2026-12-01', creneau: { debut: '08:00', fin: '09:30' }, ...extra }) as Session;
const presence = (seanceId: string, groupeId: string, statut: 'absent' | 'present' = 'absent'): Presence =>
  ({ id: `${seanceId}_E1`, seanceId, groupeId, etudiantId: 'E1', moduleId: 'M7', statut }) as Presence;

test('moduleGroups prefers the groups seen in the roll calls (debt groups)', () => {
  assert.deepEqual(moduleGroups([presence('S1', 'G6')], undefined, ['G2']), ['G6']);
  assert.deepEqual(moduleGroups([], undefined, ['G2']), ['G2']);
  assert.deepEqual(moduleGroups([presence('S1', 'G6')], 'G2', []), ['G2', 'G6']);
});

test('absences in a module followed in another group are counted', () => {
  const sessions = [session('S1', 'G6'), session('S2', 'G6'), session('S3', 'G6', { jour: '2026-12-09' })];
  const presences = [presence('S1', 'G6'), presence('S2', 'G6', 'present')];
  const groups = moduleGroups(presences, undefined, ['G2']);
  const result = countModuleAbsences({ sessions, presences, acceptedPresenceIds: new Set(), module: { compterAbsencesCm: false }, groups, now });
  assert.deepEqual(result, { seancesTenues: 2, absences: 1, absencesJustifiees: 0 });
});

test('CM, cancelled sessions and accepted justifications', () => {
  const sessions = [session('S1', 'G1', { type: 'CM' }), session('S2', 'G1', { statut: 'annulee' }), session('S3', 'G1')];
  const presences = [presence('S1', 'G1'), presence('S2', 'G1'), presence('S3', 'G1')];
  const result = countModuleAbsences({
    sessions, presences, acceptedPresenceIds: new Set(['S3_E1']), module: { compterAbsencesCm: false }, groups: ['G1'], now,
  });
  assert.deepEqual(result, { seancesTenues: 1, absences: 1, absencesJustifiees: 1 });
});
