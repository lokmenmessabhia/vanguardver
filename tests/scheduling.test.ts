import assert from 'node:assert/strict';
import test from 'node:test';
import type { CalendrierPeriode, GrilleHoraire, InscriptionDette, Session } from '../shared/types.js';
import { buildCalendarContext, evaluateDebtConflicts, resolveSlotForDate } from '../server/scheduling.js';

const DEPT = 'Département Informatique';

const periodes: CalendrierPeriode[] = [
  { id: 'p1', annee: '2026-2027', type: 'vacances', libelle: 'Vacances d’hiver', dateDebut: '2026-12-20', dateFin: '2027-01-02' },
  { id: 'p2', annee: '2026-2027', type: 'ferie', libelle: 'Yennayer', dateDebut: '2027-01-12', dateFin: '2027-01-12' },
  { id: 'p3', annee: '2026-2027', type: 'ramadan', libelle: 'Ramadan', dateDebut: '2027-02-08', dateFin: '2027-03-09' },
];

const grilles: { normale: GrilleHoraire; ramadan: GrilleHoraire } = {
  normale: {
    departement: DEPT,
    type: 'normale',
    creneaux: [
      { debut: '08:30', fin: '10:00' },
      { debut: '10:15', fin: '11:45' },
    ],
    pause: null,
  },
  ramadan: {
    departement: DEPT,
    type: 'ramadan',
    creneaux: [
      { debut: '08:30', fin: '09:30' },
      { debut: '09:40', fin: '10:40' },
    ],
    pause: null,
  },
};

test('calendrier : jours fériés et vacances bloqués, jours ouvrés libres', () => {
  const calendar = buildCalendarContext(periodes);
  assert.match(calendar.blockedReason('2026-12-24') || '', /Vacances/);
  assert.match(calendar.blockedReason('2027-01-12') || '', /férié/);
  assert.equal(calendar.blockedReason('2027-01-13'), null);
  assert.equal(calendar.isRamadan('2027-02-10'), true);
  assert.equal(calendar.isRamadan('2027-03-10'), false);
});

test('grille : un créneau loin de la grille est refusé', () => {
  const calendar = buildCalendarContext(periodes);
  assert.throws(
    () => resolveSlotForDate({ creneau: { debut: '14:00', fin: '15:30' }, jour: '2027-01-13', grilles, calendar }),
    /grille horaire/,
  );
});

test('grille : un créneau proche (glisser-déposer) est aligné sur le créneau le plus proche', () => {
  const calendar = buildCalendarContext(periodes);
  const result = resolveSlotForDate({ creneau: { debut: '10:00', fin: '11:30' }, jour: '2027-01-13', grilles, calendar });
  assert.deepEqual(result.creneau, { debut: '10:15', fin: '11:45' });
});

test('grille : pendant le Ramadan, la séance passe sur le créneau de même rang', () => {
  const calendar = buildCalendarContext(periodes);
  const normal = resolveSlotForDate({ creneau: { debut: '10:15', fin: '11:45' }, jour: '2027-01-13', grilles, calendar });
  assert.deepEqual(normal, { creneau: { debut: '10:15', fin: '11:45' }, ramadan: false });
  const ramadan = resolveSlotForDate({ creneau: { debut: '10:15', fin: '11:45' }, jour: '2027-02-10', grilles, calendar });
  assert.deepEqual(ramadan, { creneau: { debut: '09:40', fin: '10:40' }, ramadan: true });
});

test('grille : sans grille paramétrée, le créneau saisi est conservé', () => {
  const calendar = buildCalendarContext([]);
  const result = resolveSlotForDate({
    creneau: { debut: '09:00', fin: '10:30' },
    jour: '2027-01-13',
    grilles: { normale: null, ramadan: null },
    calendar,
  });
  assert.deepEqual(result.creneau, { debut: '09:00', fin: '10:30' });
});

function session(partial: Partial<Session> & Pick<Session, 'id' | 'moduleId' | 'groupeId' | 'type'>): Session {
  return {
    enseignantId: 'ENS',
    salleCode: 'A101',
    jour: '2027-01-11',
    creneau: { debut: '10:15', fin: '11:45' },
    semestre: '2026-S1',
    statut: 'publiee',
    departement: DEPT,
    faculte: 'Faculté des Sciences',
    moduleIntitule: partial.moduleId,
    groupeLibelle: partial.groupeId,
    enseignantNom: 'Enseignant',
    salleLibelle: 'A101',
    ...partial,
  };
}

const sections: Record<string, string> = { G1: 'L3::A', G2: 'L3::A', G5: 'L2::A', G6: 'L2::A' };
const sectionOf = (gid: string) => sections[gid];

const dette: InscriptionDette = {
  id: 'D1',
  etudiantId: 'ETU',
  etudiantNom: 'Yacine Boudiaf',
  groupeOrigineId: 'G2',
  moduleId: 'M7',
  moduleIntitule: 'Structures de données',
  groupeDetteId: 'G5',
  statut: 'inscrit',
  departement: DEPT,
  faculte: 'Faculté des Sciences',
  createdAt: '2026-12-01',
};

test('endetté : un TD du module en dette ne peut pas chevaucher l’EDT d’origine', () => {
  const existing = [session({ id: 'S-G2-TP', moduleId: 'M2', groupeId: 'G2', type: 'TP' })];
  const conflicts = evaluateDebtConflicts({
    candidate: { moduleId: 'M7', type: 'TD', groupeId: 'G5', jour: '2027-01-11', creneau: { debut: '10:15', fin: '11:45' } },
    existing,
    debts: [dette],
    sectionOf,
  });
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].type, 'endette');
});

test('endetté : un cours du groupe d’origine ne peut pas chevaucher une séance de dette', () => {
  const existing = [session({ id: 'S-G5-TD', moduleId: 'M7', groupeId: 'G5', type: 'TD' })];
  const conflicts = evaluateDebtConflicts({
    candidate: { moduleId: 'M1', type: 'CM', groupeId: 'G1', jour: '2027-01-11', creneau: { debut: '10:00', fin: '11:00' } },
    existing,
    debts: [dette],
    sectionOf,
  });
  assert.equal(conflicts.length, 1, 'le CM de la section de G2 touche l’étudiant endetté');
});

test('endetté : aucun conflit pour un autre groupe ou un autre créneau', () => {
  const existing = [session({ id: 'S-G5-TD', moduleId: 'M7', groupeId: 'G5', type: 'TD' })];
  assert.equal(
    evaluateDebtConflicts({
      candidate: { moduleId: 'M1', type: 'TD', groupeId: 'G1', jour: '2027-01-11', creneau: { debut: '10:15', fin: '11:45' } },
      existing,
      debts: [dette],
      sectionOf,
    }).length,
    0,
  );
  assert.equal(
    evaluateDebtConflicts({
      candidate: { moduleId: 'M2', type: 'TD', groupeId: 'G2', jour: '2027-01-11', creneau: { debut: '14:00', fin: '15:30' } },
      existing,
      debts: [dette],
      sectionOf,
    }).length,
    0,
  );
});

test('E-11 : un TP de 3 h occupe deux créneaux consécutifs et suit la grille Ramadan', () => {
  const calendar = buildCalendarContext(periodes);
  const normal = resolveSlotForDate({ creneau: { debut: '08:30', fin: '11:45' }, jour: '2027-01-13', grilles, calendar });
  assert.deepEqual(normal, { creneau: { debut: '08:30', fin: '11:45' }, ramadan: false });
  const ramadan = resolveSlotForDate({ creneau: { debut: '08:30', fin: '11:45' }, jour: '2027-02-10', grilles, calendar });
  assert.deepEqual(ramadan, { creneau: { debut: '08:30', fin: '10:40' }, ramadan: true });
});

test('E-11 : un TP de 3 h ne peut pas enjamber la pause', () => {
  const calendar = buildCalendarContext(periodes);
  const withPause = { ...grilles, normale: { ...grilles.normale, pause: { debut: '10:00', fin: '10:15' } } };
  assert.throws(
    () => resolveSlotForDate({ creneau: { debut: '08:30', fin: '11:45' }, jour: '2027-01-13', grilles: withPause, calendar }),
    /pause/,
  );
});
