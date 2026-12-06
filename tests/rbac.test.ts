import assert from 'node:assert/strict';
import test from 'node:test';
import type { AuthUser } from '../server/auth.js';
import type { Module, Session } from '../shared/types.js';
import {
  canManageModule,
  canReadDepartment,
  canReadResource,
  canReadSession,
  canRecordAttendance,
} from '../server/rbac.js';

const DEPT_INFO = 'Département Informatique';
const DEPT_MATH = 'Département Mathématiques';
const DEPT_GENIE = 'Département d\'Ingénieurs';
const FACULTY = 'Faculté des Sciences';

function user(role: AuthUser['role'], overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    uid: `${role}-user`,
    role,
    departement: DEPT_INFO,
    faculte: FACULTY,
    groupeIds: [],
    moduleIds: [],
    ...overrides,
  };
}

test('un étudiant G2 ne peut pas lire une ressource M1 réservée à G1 (403)', () => {
  const studentG2 = user('A1', { uid: 'etudiant.autre', groupeIds: ['G2'], moduleIds: ['M2', 'M3', 'M5'] });
  const resource = {
    departement: DEPT_INFO,
    faculte: FACULTY,
    moduleId: 'M1',
    audienceGroupeId: 'G1',
    auteurId: 'enseignant',
  };
  assert.equal(canReadResource(studentG2, resource), false);
});

test('un étudiant G1 peut lire une ressource M1 de son groupe', () => {
  const studentG1 = user('A1', { uid: 'etudiant.a', groupeIds: ['G1'], moduleIds: ['M1', 'M2', 'M3'] });
  const resource = {
    departement: DEPT_INFO,
    faculte: FACULTY,
    moduleId: 'M1',
    audienceGroupeId: 'G1',
  };
  assert.equal(canReadResource(studentG1, resource), true);
});

test('l’enseignant auteur garde l’accès même sur une audience ciblée', () => {
  const teacher = user('A2', { uid: 'enseignant', moduleIds: ['M2'] });
  const resource = {
    departement: DEPT_INFO,
    faculte: FACULTY,
    moduleId: 'M1',
    audienceGroupeId: 'G1',
    auteurId: 'enseignant',
  };
  assert.equal(canReadResource(teacher, resource), true);
});

test('le cloisonnement départemental N1 est appliqué aux ressources', () => {
  const n1Info = user('N1', { departement: DEPT_INFO });
  const n1Math = user('N1', { departement: DEPT_MATH });
  const resource = { departement: DEPT_INFO, faculte: FACULTY, moduleId: 'M1' };
  assert.equal(canReadResource(n1Info, resource), true);
  assert.equal(canReadResource(n1Math, resource), false);
});

test('le doyen (N2) voit les départements de la seule faculté qu’il supervise', () => {
  const dean = user('N2', { departement: DEPT_INFO, faculte: FACULTY });
  assert.equal(canReadDepartment(dean, DEPT_INFO, FACULTY), true);
  assert.equal(canReadDepartment(dean, DEPT_MATH, FACULTY), true);
  assert.equal(canReadDepartment(dean, DEPT_GENIE, FACULTY), true);
});

test('le doyen (N2) ne voit pas les départements d’une autre faculté', () => {
  const deanOtherFaculty = user('N2', { departement: DEPT_INFO, faculte: 'Faculté de Droit' });
  assert.equal(canReadDepartment(deanOtherFaculty, DEPT_INFO, FACULTY), false);
  assert.equal(canReadDepartment(deanOtherFaculty, DEPT_INFO, 'Faculté de Droit'), true);
});

test('le doyen (N2) ne voit aucun département sans faculté définie (fail closed)', () => {
  const dean = user('N2', { departement: DEPT_INFO });
  assert.equal(canReadDepartment(dean, DEPT_INFO, undefined), false);
});

test('seul l’enseignant titulaire peut faire l’appel d’une séance', () => {
  const session = {
    id: 'SEANCE-1',
    enseignantId: 'enseignant',
    groupeId: 'G1',
    departement: DEPT_INFO,
    faculte: FACULTY,
    statut: 'publiee',
  } as unknown as Session;
  assert.equal(canRecordAttendance(user('A2', { uid: 'enseignant' }), session), true);
  assert.equal(canRecordAttendance(user('A2', { uid: 'enseignant2' }), session), false);
  assert.equal(canRecordAttendance(user('N1', { uid: 'n1' }), session), false);
  assert.equal(
    canRecordAttendance(user('A2', { uid: 'enseignant' }), { ...session, statut: 'annulee' }),
    false,
  );
});

test('la lecture d’une séance respecte le groupe et le département', () => {
  const session = {
    id: 'SEANCE-1',
    enseignantId: 'enseignant',
    groupeId: 'G1',
    departement: DEPT_INFO,
    faculte: FACULTY,
    statut: 'publiee',
  } as unknown as Session;
  assert.equal(canReadSession(user('A1', { groupeIds: ['G1'] }), session), true);
  assert.equal(canReadSession(user('A1', { groupeIds: ['G2'] }), session), false);
  assert.equal(canReadSession(user('N1', { departement: DEPT_INFO }), session), true);
  assert.equal(canReadSession(user('N1', { departement: DEPT_MATH }), session), false);
});

test('un étudiant peut lire un CM de sa section même si groupeId pointe vers un autre groupe de la section', () => {
  const cmSession = {
    id: 'SEANCE-CM-A',
    type: 'CM',
    enseignantId: 'enseignant',
    groupeId: 'G1',
    sectionGroupIds: ['G1', 'G2'],
    departement: DEPT_INFO,
    faculte: FACULTY,
    statut: 'publiee',
  } as unknown as Session;
  assert.equal(canReadSession(user('A1', { groupeIds: ['G2'] }), cmSession), true);
  assert.equal(canReadSession(user('A1', { groupeIds: ['G4'] }), cmSession), false);
});

test('un enseignant ne gère que les modules explicitement rattachés', () => {
  const module = { id: 'M1' } as Module;
  assert.equal(canManageModule(user('A2', { moduleIds: ['M1'] }), module), true);
  assert.equal(canManageModule(user('A2', { moduleIds: ['M2'] }), module), false);
  assert.equal(canManageModule(user('A1', { moduleIds: ['M1'] }), module), false);
});
