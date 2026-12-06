import assert from 'node:assert/strict';
import test from 'node:test';
import { scopeOfRequest } from '../server/delegationScopes.js';

test('les lectures restent permises en mode adjoint', () => {
  assert.equal(scopeOfRequest('GET', '/sessions'), 'read');
  assert.equal(scopeOfRequest('GET', '/stats/overview'), 'read');
  assert.equal(scopeOfRequest('GET', '/delegations'), 'read');
});

test('chaque écriture du chef est rattachée à son périmètre', () => {
  assert.equal(scopeOfRequest('POST', '/sessions'), 'edt');
  assert.equal(scopeOfRequest('PATCH', '/sessions/S1'), 'edt');
  assert.equal(scopeOfRequest('POST', '/sessions/S1/move'), 'edt');
  assert.equal(scopeOfRequest('POST', '/sessions/S1/replace'), 'edt');
  assert.equal(scopeOfRequest('POST', '/timetable/publish'), 'edt');
  assert.equal(scopeOfRequest('POST', '/rattrapages/R1/decision'), 'edt');
  assert.equal(scopeOfRequest('POST', '/emds/publish'), 'emd');
  assert.equal(scopeOfRequest('PATCH', '/justifications/J1'), 'absences');
  assert.equal(scopeOfRequest('POST', '/exclusions'), 'absences');
  assert.equal(scopeOfRequest('PUT', '/modules/M1/threshold'), 'absences');
  assert.equal(scopeOfRequest('POST', '/teacher-absences/detect'), 'enseignants');
  assert.equal(scopeOfRequest('POST', '/voeux-dept/C1/validate'), 'voeux');
  assert.equal(scopeOfRequest('POST', '/voeux/campagnes'), 'voeux');
  assert.equal(scopeOfRequest('PUT', '/affectations/A1'), 'voeux');
  assert.equal(scopeOfRequest('POST', '/dettes'), 'dettes');
  assert.equal(scopeOfRequest('DELETE', '/dettes/D1'), 'dettes');
  assert.equal(scopeOfRequest('PUT', '/settings/grilles'), 'parametres');
});

test('les écritures personnelles restent permises', () => {
  assert.equal(scopeOfRequest('POST', '/notifications/read-all'), 'personal');
  assert.equal(scopeOfRequest('POST', '/push/subscribe'), 'personal');
});

test('un adjoint ne peut ni sous-déléguer ni faire des actions hors des droits du chef', () => {
  assert.equal(scopeOfRequest('POST', '/delegations'), null);
  assert.equal(scopeOfRequest('POST', '/delegations/D1/revoke'), null);
  assert.equal(scopeOfRequest('POST', '/sessions/S1/attendance'), null);
  assert.equal(scopeOfRequest('POST', '/qr/scan'), null);
  assert.equal(scopeOfRequest('POST', '/dettes/D1/choice'), null);
});
