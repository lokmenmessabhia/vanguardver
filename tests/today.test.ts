import assert from 'node:assert/strict';
import test from 'node:test';
import type { RateSummary, Session } from '../shared/types.js';
import {
  absencesBeforeAlert,
  modulesAtRisk,
  pickHeroSession,
  sessionTiming,
  sessionsToClose,
  upcomingSessions,
} from '../src/utils/today.js';

function session(partial: Partial<Session> & Pick<Session, 'id' | 'jour'>): Session {
  return {
    moduleId: 'M1',
    type: 'CM',
    groupeId: 'G1',
    enseignantId: 'T1',
    salleCode: 'A1',
    creneau: { debut: '08:00', fin: '09:30' },
    semestre: 'S1',
    statut: 'publiee',
    departement: 'INFO',
    faculte: 'FS',
    moduleIntitule: 'Algo',
    groupeLibelle: 'G1',
    enseignantNom: 'Prof',
    salleLibelle: 'Amphi A',
    ...partial,
  };
}

// Jeudi 3 décembre 2026, 09:00 (heure locale).
const NOW = new Date(2026, 11, 3, 9, 0);

test('sessionTiming : en cours, plus tard aujourd’hui, demain, passée', () => {
  assert.deepEqual(sessionTiming(session({ id: 'a', jour: '2026-12-03' }), NOW), { kind: 'live', minutesLeft: 30 });
  assert.deepEqual(
    sessionTiming(session({ id: 'b', jour: '2026-12-03', creneau: { debut: '10:00', fin: '11:30' } }), NOW),
    { kind: 'today', minutesUntil: 60 },
  );
  assert.deepEqual(sessionTiming(session({ id: 'c', jour: '2026-12-04' }), NOW), { kind: 'tomorrow' });
  assert.deepEqual(sessionTiming(session({ id: 'd', jour: '2026-12-10' }), NOW), { kind: 'later' });
  assert.equal(sessionTiming(session({ id: 'e', jour: '2026-12-02' }), NOW), null);
  assert.equal(
    sessionTiming(session({ id: 'f', jour: '2026-12-03', creneau: { debut: '07:00', fin: '08:30' } }), NOW),
    null,
  );
});

test('pickHeroSession préfère la séance en cours et ignore annulées et brouillons', () => {
  const list = [
    session({ id: 'later', jour: '2026-12-03', creneau: { debut: '10:00', fin: '11:30' } }),
    session({ id: 'live', jour: '2026-12-03' }),
  ];
  assert.equal(pickHeroSession(list, NOW)?.session.id, 'live');

  const cancelled = [
    session({ id: 'x', jour: '2026-12-03', statut: 'annulee' }),
    session({ id: 'y', jour: '2026-12-03', creneau: { debut: '09:30', fin: '11:00' }, statut: 'brouillon' }),
    session({ id: 'z', jour: '2026-12-04' }),
  ];
  assert.equal(pickHeroSession(cancelled, NOW)?.session.id, 'z');
  assert.equal(pickHeroSession([], NOW), null);
});

test('upcomingSessions trie chronologiquement', () => {
  const list = upcomingSessions(
    [
      session({ id: 'b', jour: '2026-12-06' }),
      session({ id: 'a', jour: '2026-12-03', creneau: { debut: '14:00', fin: '15:30' } }),
      session({ id: 'old', jour: '2026-11-30' }),
    ],
    NOW,
  );
  assert.deepEqual(list.map((s) => s.id), ['a', 'b']);
});

test('sessionsToClose : séances terminées des 7 derniers jours sans appel clôturé', () => {
  const list = sessionsToClose(
    [
      session({ id: 'ok', jour: '2026-12-01' }),
      session({ id: 'closed', jour: '2026-12-01', appelClosAt: '2026-12-01T10:00:00Z' }),
      session({ id: 'other', jour: '2026-12-01', enseignantId: 'T2' }),
      session({ id: 'tooOld', jour: '2026-11-20' }),
      session({ id: 'live', jour: '2026-12-03' }),
      session({ id: 'draft', jour: '2026-12-02', statut: 'brouillon' }),
    ],
    'T1',
    NOW,
  );
  assert.deepEqual(list.map((s) => s.id), ['ok']);
});

test('RG-12 : absences restantes avant l’alerte et modules à risque', () => {
  assert.equal(absencesBeforeAlert({ seuil: 5, absencesInjustifiees: 3 }), 3);
  assert.equal(absencesBeforeAlert({ seuil: 5, absencesInjustifiees: 5 }), 1);
  assert.equal(absencesBeforeAlert({ seuil: 5, absencesInjustifiees: 8 }), 0);

  const base: Omit<RateSummary, 'moduleId' | 'alerte' | 'preavis'> = {
    moduleIntitule: 'M',
    seuil: 5,
    seancesTenues: 10,
    absences: 5,
    absencesJustifiees: 0,
    absencesInjustifiees: 5,
    taux: 0.5,
    tauxInjustifie: 0.5,
  };
  const risk = modulesAtRisk([
    { ...base, moduleId: 'p', alerte: false, preavis: true },
    { ...base, moduleId: 'a', alerte: true, absencesInjustifiees: 6 },
    { ...base, moduleId: 'n', alerte: true, comptee: false },
    { ...base, moduleId: 'ok', alerte: false, preavis: false },
  ]);
  assert.deepEqual(risk.map((s) => s.moduleId), ['a', 'p']);
});
