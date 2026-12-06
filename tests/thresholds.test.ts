import assert from 'node:assert/strict';
import test from 'node:test';
import { absenceLevel } from '../shared/thresholds.js';

test('RG-12 : rien sous le seuil, préavis à la 5e absence, alerte à la 6e', () => {
  assert.equal(absenceLevel(4, 5), 'aucun');
  assert.equal(absenceLevel(5, 5), 'preavis');
  assert.equal(absenceLevel(6, 5), 'alerte');
  assert.equal(absenceLevel(9, 5), 'alerte');
});

test('RG-12 : seuil modifié par le chef de département', () => {
  assert.equal(absenceLevel(3, 3), 'preavis');
  assert.equal(absenceLevel(4, 3), 'alerte');
});

test('RG-11 : une matière non comptée ne déclenche rien', () => {
  assert.equal(absenceLevel(7, 5, false), 'aucun');
});
