import assert from 'node:assert/strict';
import test from 'node:test';
import type { Group, Session } from '../shared/types.js';
import {
  buildSectionsCatalog,
  buildWeeklySessionId,
  evaluateSessionConflicts,
  formatSectionLabel,
  getSectionKey,
  isStudyDayIso,
  nextStudyDayIso,
  parseSubgroup,
  parseWeeklySessionId,
  studentsOfSubgroup,
  subgroupLabel,
} from '../shared/timetable.js';

const DEPT_INFO = 'Département Informatique';
const FACULTY = 'Faculté des Sciences';

const G1: Group = {
  id: 'G1',
  libelle: 'L3 Informatique — Sec. A · G1',
  specialite: 'Informatique',
  niveau: 'L3',
  section: 'A',
  etudiants: [],
  departement: DEPT_INFO,
  faculte: FACULTY,
};

const G2: Group = {
  id: 'G2',
  libelle: 'L3 Informatique — Sec. A · G2',
  specialite: 'Informatique',
  niveau: 'L3',
  section: 'A',
  etudiants: [],
  departement: DEPT_INFO,
  faculte: FACULTY,
};

const G4: Group = {
  id: 'G4',
  libelle: 'L3 Informatique — Sec. B · G1',
  specialite: 'Informatique',
  niveau: 'L3',
  section: 'B',
  etudiants: [],
  departement: DEPT_INFO,
  faculte: FACULTY,
};

function makeGroupMap(groups: Group[]) {
  const map = new Map<string, { sectionKey: string; sectionLabel: string }>();
  for (const g of groups) {
    map.set(g.id, { sectionKey: getSectionKey(g), sectionLabel: formatSectionLabel(g) });
  }
  return map;
}

function makeSession(overrides: Partial<Session>): Session {
  return {
    id: 'SEANCE-1',
    moduleId: 'M1',
    type: 'TD',
    groupeId: 'G1',
    enseignantId: 'ENS-1',
    salleCode: 'A101',
    jour: '2026-12-06',
    creneau: { debut: '08:30', fin: '10:00' },
    semestre: '2026-S1',
    statut: 'brouillon',
    departement: DEPT_INFO,
    faculte: FACULTY,
    moduleIntitule: 'Algorithmique',
    groupeLibelle: 'G1',
    enseignantNom: 'Dr. Haddad',
    salleLibelle: 'A101',
    ...overrides,
  };
}

test('isStudyDayIso autorise dimanche à jeudi et refuse vendredi et samedi', () => {
  assert.equal(isStudyDayIso('2026-12-06'), true); // Dimanche
  assert.equal(isStudyDayIso('2026-12-07'), true); // Lundi
  assert.equal(isStudyDayIso('2026-12-08'), true); // Mardi
  assert.equal(isStudyDayIso('2026-12-09'), true); // Mercredi
  assert.equal(isStudyDayIso('2026-12-10'), true); // Jeudi
  assert.equal(isStudyDayIso('2026-12-04'), false); // Vendredi
  assert.equal(isStudyDayIso('2026-12-05'), false); // Samedi
});

test('nextStudyDayIso saute vendredi et samedi après jeudi', () => {
  assert.equal(nextStudyDayIso('2026-12-03'), '2026-12-06'); // Jeudi -> Dimanche
  assert.equal(nextStudyDayIso('2026-12-06'), '2026-12-07'); // Dimanche -> Lundi
});

test('parseWeeklySessionId et buildWeeklySessionId gèrent les identifiants hebdomadaires', () => {
  const id = buildWeeklySessionId('abc-123', 4);
  assert.equal(id, 'SEANCE-W-abc-123-04');
  assert.deepEqual(parseWeeklySessionId(id), { seriesId: 'abc-123', weekIndex: 4 });
  assert.equal(parseWeeklySessionId('SEANCE-ponctuelle-1'), null);
});

test('buildSectionsCatalog regroupe les groupes par section', () => {
  const sections = buildSectionsCatalog([G1, G2, G4]);
  assert.equal(sections.length, 2);
  const secA = sections.find((s) => s.section === 'A');
  assert.ok(secA);
  assert.deepEqual(
    secA.groups.map((g) => g.id),
    ['G1', 'G2'],
  );
});

test('evaluateSessionConflicts autorise G1 TD et G2 TP en parallèle dans la même section', () => {
  const groupSectionMap = makeGroupMap([G1, G2, G4]);
  const existing = [
    makeSession({ id: 'S1', type: 'TD', groupeId: 'G1', enseignantId: 'ENS-1', salleCode: 'A101' }),
  ];
  const conflicts = evaluateSessionConflicts({
    candidate: {
      type: 'TP',
      groupeId: 'G2',
      enseignantId: 'ENS-2',
      salleCode: 'LAB-1',
      jour: '2026-12-06',
      creneau: { debut: '08:30', fin: '10:00' },
    },
    existing,
    groupSectionMap,
  });
  assert.equal(conflicts.length, 0);
});

test('evaluateSessionConflicts bloque un TD/TP si la section a un CM en même temps', () => {
  const groupSectionMap = makeGroupMap([G1, G2, G4]);
  const existing = [
    makeSession({
      id: 'S-CM',
      type: 'CM',
      groupeId: 'G1',
      enseignantId: 'ENS-1',
      salleCode: 'AMPHI-1',
    }),
  ];
  const conflicts = evaluateSessionConflicts({
    candidate: {
      type: 'TD',
      groupeId: 'G2', // Autre groupe mais même Section A
      enseignantId: 'ENS-2',
      salleCode: 'B201',
      jour: '2026-12-06',
      creneau: { debut: '09:00', fin: '10:30' },
    },
    existing,
    groupSectionMap,
  });
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].type, 'section');
});

test('evaluateSessionConflicts bloque un CM si un groupe de la section a déjà un TD/TP', () => {
  const groupSectionMap = makeGroupMap([G1, G2, G4]);
  const existing = [
    makeSession({
      id: 'S-TD-G2',
      type: 'TD',
      groupeId: 'G2',
      enseignantId: 'ENS-2',
      salleCode: 'B201',
    }),
  ];
  const conflicts = evaluateSessionConflicts({
    candidate: {
      type: 'CM',
      groupeId: 'G1',
      sectionKey: getSectionKey(G1),
      enseignantId: 'ENS-1',
      salleCode: 'AMPHI-1',
      jour: '2026-12-06',
      creneau: { debut: '08:30', fin: '10:00' },
    },
    existing,
    groupSectionMap,
  });
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].type, 'section');
});

test('evaluateSessionConflicts détecte les conflits enseignant, salle et groupe', () => {
  const groupSectionMap = makeGroupMap([G1, G2, G4]);
  const existing = [
    makeSession({
      id: 'S-TD-G1',
      type: 'TD',
      groupeId: 'G1',
      enseignantId: 'ENS-1',
      salleCode: 'A101',
    }),
  ];
  const conflicts = evaluateSessionConflicts({
    candidate: {
      type: 'TP',
      groupeId: 'G1',
      enseignantId: 'ENS-1',
      salleCode: 'A101',
      jour: '2026-12-06',
      creneau: { debut: '08:30', fin: '10:00' },
    },
    existing,
    groupSectionMap,
  });
  assert.deepEqual(
    conflicts.map((c) => c.type).sort(),
    ['enseignant', 'groupe', 'salle'],
  );
});

test('E-11 : libellé et lecture du sous-groupe de TP', () => {
  assert.equal(subgroupLabel('G1'), 'G1');
  assert.equal(subgroupLabel('G1', 'A'), 'G1 · TP A');
  assert.equal(parseSubgroup('G1 · TP B'), 'B');
  assert.equal(parseSubgroup('G1'), undefined);
});

test('E-11 : les sous-groupes A et B se partagent le groupe dans l’ordre de la liste', () => {
  const students = ['e1', 'e2', 'e3', 'e4', 'e5'];
  assert.deepEqual(studentsOfSubgroup(students, 'A'), ['e1', 'e2', 'e3']);
  assert.deepEqual(studentsOfSubgroup(students, 'B'), ['e4', 'e5']);
  assert.deepEqual(studentsOfSubgroup(students), students);
});

test('E-11 : TP A et TP B du même groupe en parallèle, mais pas deux fois le même sous-groupe', () => {
  const groupSectionMap = makeGroupMap([G1, G2, G4]);
  const existing = [
    makeSession({ id: 'S1', type: 'TP', groupeId: 'G1', groupeLibelle: 'G1 · TP A', enseignantId: 'ENS-1', salleCode: 'LAB-1' }),
  ];
  const candidate = {
    type: 'TP' as const,
    groupeId: 'G1',
    enseignantId: 'ENS-2',
    salleCode: 'LAB-2',
    jour: '2026-12-06',
    creneau: { debut: '08:30', fin: '10:00' },
  };
  assert.equal(evaluateSessionConflicts({ candidate: { ...candidate, sousGroupe: 'B' }, existing, groupSectionMap }).length, 0);
  const same = evaluateSessionConflicts({ candidate: { ...candidate, sousGroupe: 'A' }, existing, groupSectionMap });
  assert.ok(same.some((c) => c.type === 'groupe'));
  const whole = evaluateSessionConflicts({ candidate, existing, groupSectionMap });
  assert.ok(whole.some((c) => c.type === 'groupe'));
});
