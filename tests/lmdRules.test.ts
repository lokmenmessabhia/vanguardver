import assert from 'node:assert/strict';
import test from 'node:test';
import { debtsOf, decide, semesterCredits, type SimSemester } from '../shared/lmdRules.js';

function semester(id: string, niveau: SimSemester['niveau'], acquired: boolean[], opts: Partial<SimSemester> = {}): SimSemester {
  // 2 UE : UEF (2 matières de 9 crédits) + UEM (2 matières de 6 crédits) = 30 crédits
  const credits = [9, 9, 6, 6];
  const mods = acquired.map((a, i) => ({ id: `${id}-m${i}`, intitule: `${id} matière ${i + 1}`, credits: credits[i], acquis: a }));
  return {
    id,
    label: id,
    niveau,
    acquisParCompensation: false,
    units: [
      { id: `${id}-uef`, type: 'UEF', intitule: 'UEF', modules: mods.slice(0, 2), acquiseParCompensation: false },
      { id: `${id}-uem`, type: 'UEM', intitule: 'UEM', modules: mods.slice(2), acquiseParCompensation: false },
    ],
    ...opts,
  };
}

test('crédits : semestre acquis par compensation = 30 crédits', () => {
  assert.equal(semesterCredits(semester('S1', 'L1', [false, true, true, true], { acquisParCompensation: true })), 30);
  assert.equal(semesterCredits(semester('S1', 'L1', [false, true, true, true])), 21);
});

test('L1 → L2 : 60 crédits = passage, 45 à 59 = passage avec dettes, moins = redoublement', () => {
  assert.equal(decide('L1', [semester('S1', 'L1', [true, true, true, true]), semester('S2', 'L1', [true, true, true, true])]).verdict, 'passage');
  const avecDettes = decide('L1', [semester('S1', 'L1', [true, true, true, true]), semester('S2', 'L1', [false, true, true, true])]);
  assert.equal(avecDettes.verdict, 'passage_dettes');
  assert.equal(avecDettes.dettes.length, 1);
  assert.equal(decide('L1', [semester('S1', 'L1', [false, false, true, true]), semester('S2', 'L1', [false, true, true, true])]).verdict, 'redoublement');
});

test('dette : une matière d’une unité acquise par compensation n’est pas repassée', () => {
  const s = semester('S3', 'L2', [false, true, true, true]);
  s.units[0].acquiseParCompensation = true;
  assert.equal(debtsOf([s]).length, 0);
});

test('L2 → L3 : de droit à 90 crédits cumulés (arrêté 1023)', () => {
  const l1 = [semester('S1', 'L1', [true, true, true, true]), semester('S2', 'L1', [true, true, true, true])];
  const l2ok = [semester('S3', 'L2', [true, true, true, true]), semester('S4', 'L2', [false, false, false, true])];
  assert.equal(decide('L2', [...l1, ...l2ok]).verdict, 'passage_dettes');
  const l2ko = [semester('S3', 'L2', [false, true, false, false]), semester('S4', 'L2', [false, false, false, true])];
  assert.equal(decide('L2', [...l1, ...l2ko], 2).verdict, 'redoublement');
  assert.equal(decide('L2', [...l1, ...l2ko], 4).verdict, 'exclusion');
});

test('M2 : pas de compensation', () => {
  const s = semester('S3', 'M2', [false, true, true, true], { acquisParCompensation: true });
  assert.equal(semesterCredits(s), 21);
});
