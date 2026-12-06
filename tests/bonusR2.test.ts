import assert from 'node:assert/strict';
import test from 'node:test';
import type { AbsenceEnseignant, Affectation, ChargeEnseignant, Emd } from '../shared/types.js';
import { normalizeTime, parseTimetableCsv, resolveRowDate, splitCsvLine } from '../server/csvTimetable.js';
import { evaluateEmdConflicts, MAX_EMD_PER_DAY, splitStudentsIntoRooms } from '../server/emdRules.js';
import { buildMonthlyTeacherAbsenceReport, isValidMonth, previousMonth } from '../server/teacherAbsenceReport.js';
import { buildChargeRecap } from '../src/utils/chargeRecap.js';

// E-14 : import CSV de l'emploi du temps.
test('E-14 : CSV point-virgule, en-têtes accentués et alias, heures normalisées', () => {
  const csv = '﻿Matière;Type;Groupe;Enseignant;Salle;Jour;Heure début;Heure fin\nM1;td;G1;Dr. Haddad;A101;Dimanche;8h30;10:00\n\n';
  const { rows, errors } = parseTimetableCsv(csv);
  assert.deepEqual(errors, []);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].type, 'TD');
  assert.equal(rows[0].debut, '08:30');
  assert.equal(rows[0].ligne, 2);
});

test('E-14 : colonnes manquantes et lignes invalides sont signalées', () => {
  assert.match(parseTimetableCsv('module,type\nM1,CM').errors[0].message, /Colonnes manquantes/);
  const csv = 'module,type,groupe,enseignant,salle,jour,debut,fin\nM1,XX,G1,E,A101,lundi,08:30,10:00\nM1,CM,,E,A101,lundi,08:30,10:00';
  const { rows, errors } = parseTimetableCsv(csv);
  assert.equal(rows.length, 0);
  assert.equal(errors.length, 2);
});

test('E-14 : guillemets, heures et jours', () => {
  assert.deepEqual(splitCsvLine('"Algo; avancée";TD;"dit ""x"""', ';'), ['Algo; avancée', 'TD', 'dit "x"']);
  assert.equal(normalizeTime('9.15'), '09:15');
  assert.deepEqual(resolveRowDate('Mercredi', '2026-12-06'), { jour: '2026-12-09', weekly: true });
  assert.deepEqual(resolveRowDate('2027-01-10', '2026-12-06'), { jour: '2027-01-10', weekly: false });
  assert.deepEqual(resolveRowDate('7/1/2027', '2026-12-06'), { jour: '2027-01-07', weekly: false });
  assert.equal(resolveRowDate('demain', '2026-12-06'), null);
});

// E-12 : EMD.
function emd(overrides: Partial<Emd>): Emd {
  return {
    id: 'EMD-1', moduleId: 'M1', moduleIntitule: 'Algorithmique', semestre: '2026-S1', sectionKey: 'k', sectionLabel: 'Sec. A',
    groupeIds: ['G1', 'G2'], jour: '2027-01-10', creneau: { debut: '08:30', fin: '10:00' }, salles: ['AMPHI-1'],
    surveillants: [], surveillantsNoms: [], effectif: 60, capacite: 120, statut: 'brouillon',
    departement: 'D', faculte: 'F', createdAt: '2026-12-01', ...overrides,
  };
}

test(`E-12 : au plus ${MAX_EMD_PER_DAY} EMD par jour et par section`, () => {
  const base = { sessions: [], names: new Map<string, string>(), effectif: 60, capacite: 120, blockedReason: null };
  const candidate = { jour: '2027-01-10', creneau: { debut: '14:00', fin: '15:30' }, salles: ['AMPHI-2'], surveillants: [], groupeIds: ['G1'] };
  const one = [emd({ id: 'E1' })];
  assert.equal(evaluateEmdConflicts({ ...base, candidate, emds: one }).length, 0);
  const two = [emd({ id: 'E1' }), emd({ id: 'E2', moduleIntitule: 'Réseaux', creneau: { debut: '10:15', fin: '11:45' } })];
  assert.match(evaluateEmdConflicts({ ...base, candidate, emds: two })[0].message, /2 maximum par jour/);
  const cancelled = [emd({ id: 'E1' }), emd({ id: 'E2', statut: 'annulee' })];
  assert.equal(evaluateEmdConflicts({ ...base, candidate, emds: cancelled }).length, 0);
});

test('E-12 : répartition alphabétique des étudiants par salle, sans perte', () => {
  const students = Array.from({ length: 10 }, (_, i) => ({ id: `E${i}`, nom: `Nom ${String.fromCharCode(74 - i)}`, groupe: 'G1' }));
  const rooms = splitStudentsIntoRooms(students, [{ code: 'A', capacite: 6 }, { code: 'B', capacite: 4 }]);
  assert.deepEqual(rooms.map((r) => r.etudiants.length), [6, 4]);
  assert.equal(rooms[0].etudiants[0].nom, 'Nom A');
  assert.equal(new Set(rooms.flatMap((r) => r.etudiants.map((e) => e.id))).size, 10);
});

// AE-08 : synthèse mensuelle.
function absence(overrides: Partial<AbsenceEnseignant>): AbsenceEnseignant {
  return {
    id: 'A', enseignantId: 'T1', enseignantNom: 'Dr. Haddad', dateDebut: '2026-11-03', dateFin: '2026-11-03', origine: 'declaree',
    statut: 'justifiee', motif: '', decisionMotif: '', action: 'aucune', seancesIds: ['S1', 'S2'],
    departement: 'Informatique', faculte: 'F', createdAt: '2026-11-03', ...overrides,
  };
}

test('AE-08 : totaux par enseignant et par département, mois et annulées filtrés', () => {
  const report = buildMonthlyTeacherAbsenceReport(
    [
      absence({ id: 'A1' }),
      absence({ id: 'A2', statut: 'declaree', action: 'remplacement', seancesIds: [] , seanceId: 'S3' }),
      absence({ id: 'A3', enseignantId: 'T2', enseignantNom: 'Dr. Amrani', departement: 'Maths', statut: 'levee' }),
      absence({ id: 'A4', statut: 'annulee' }),
      absence({ id: 'A5', dateDebut: '2026-10-30' }),
    ],
    '2026-11',
    'Faculté',
  );
  assert.equal(report.totaux.absences, 3);
  assert.equal(report.totaux.enseignants, 2);
  assert.equal(report.enseignants[0].enseignantId, 'T1');
  assert.deepEqual(
    { s: report.enseignants[0].seances, c: report.enseignants[0].confirmees, p: report.enseignants[0].enAttente, r: report.enseignants[0].remplacees },
    { s: 3, c: 1, p: 1, r: 1 },
  );
  assert.deepEqual(report.departements.map((d) => d.departement), ['Informatique', 'Maths']);
});

test('AE-08 : mois valide et mois précédent', () => {
  assert.equal(isValidMonth('2026-11'), true);
  assert.equal(isValidMonth('2026-13'), false);
  assert.equal(previousMonth(new Date(2027, 0, 5)), '2026-12');
});

// V-08 : récapitulatif des charges.
test('V-08 : lignes par matière et type, total égal à la charge', () => {
  const aff = (o: Partial<Affectation>): Affectation =>
    ({ id: 'X', campagneId: 'C', moduleId: 'M1', moduleIntitule: 'Algo', type: 'TD', cible: 'G1', cibleLibelle: 'G1', heuresHebdo: 1.5, enseignantId: 'T1', enseignantNom: 'Dr. Haddad', vacataire: false, origine: 'voeu', ...o }) as Affectation;
  const charge: ChargeEnseignant = { enseignantId: 'T1', enseignantNom: 'Dr. Haddad', vacataire: false, heuresHebdo: 4.5, heuresBase: 4.5, chargeReference: 9, heuresComplementaires: 0, surcharge: false };
  const [recap] = buildChargeRecap(
    [aff({ id: '1' }), aff({ id: '2', cible: 'G2', cibleLibelle: 'G2' }), aff({ id: '3', type: 'CM', cibleLibelle: 'Sec. A' }), aff({ id: '4', enseignantId: 'T2' })],
    [charge],
  );
  assert.equal(recap.lignes.length, 2);
  assert.deepEqual(recap.lignes.find((l) => l.type === 'TD')?.cibles, ['G1', 'G2']);
  assert.equal(recap.totalLignes, charge.heuresHebdo);
});

test('E-13 : la reconduction garde le format des séries (une semaine sur deux, semaine B, sous-groupe de TP, TP de 3 h)', async () => {
  const { planReconduction } = await import('../server/reconductionPlan');
  const s = (id: string, jour: string, extra: Record<string, unknown> = {}) =>
    ({ id, jour, type: 'TD', groupeLibelle: 'G1', creneau: { debut: '08:00', fin: '09:30' }, ...extra }) as never;
  // Semestre source : semaine 1 = dimanche 2026-09-06.
  const plan = planReconduction(
    [
      s('SEANCE-W-WEEK-01', '2026-09-07'), s('SEANCE-W-WEEK-02', '2026-09-14'),
      // TP 3 h, sous-groupe B, une semaine sur deux en semaine B (à partir de la semaine 2).
      s('SEANCE-W-TPB-01', '2026-09-16', { type: 'TP', groupeLibelle: 'G1 · TP B', creneau: { debut: '08:00', fin: '11:10' } }),
      s('SEANCE-W-TPB-02', '2026-09-30', { type: 'TP', groupeLibelle: 'G1 · TP B', creneau: { debut: '08:00', fin: '11:10' } }),
      s('SEANCE-PONCTUELLE', '2026-09-08'),
    ],
    '2027-02-07',
    14,
  );
  assert.equal(plan.length, 2, 'la séance ponctuelle n’est pas reconduite');
  const weekly = plan.find((p) => p.source.id.includes('WEEK'))!;
  assert.deepEqual([weekly.jour, weekly.recurrence, weekly.weeks, weekly.sousGroupe], ['2027-02-08', 'hebdomadaire', 14, undefined]);
  const tp = plan.find((p) => p.source.id.includes('TPB'))!;
  assert.deepEqual([tp.jour, tp.recurrence, tp.weeks, tp.sousGroupe], ['2027-02-17', 'quinzaine', 7, 'B']);
  assert.equal(tp.source.creneau.fin, '11:10', 'le TP de 3 h garde ses deux créneaux');
});

test('E-14 : le CSV accepte « quinzaine » et la colonne sous_groupe (TP seulement)', async () => {
  const { parseTimetableCsv } = await import('../server/csvTimetable');
  const { rows, errors } = parseTimetableCsv(
    'module;type;groupe;enseignant;salle;jour;debut;fin;recurrence;sous_groupe\n' +
      'M2;TP;G1;Dr A;LAB-1;mercredi;08:00;11:10;quinzaine;A\n' +
      'M2;TD;G1;Dr A;B201;lundi;08:00;09:30;hebdomadaire;B\n',
  );
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].recurrence, rows[0].sousGroupe], ['quinzaine', 'A']);
  assert.match(errors[0].message, /que les TP/);
});

test('E-11 : une alternance A/B (deux séries une semaine sur deux) est reconduite en A puis B, même créneau', async () => {
  const { planReconduction } = await import('../server/reconductionPlan');
  const tp = (id: string, jour: string, sub: 'A' | 'B') =>
    ({ id, jour, type: 'TP', groupeLibelle: `G1 · TP ${sub}`, creneau: { debut: '08:00', fin: '11:10' } }) as never;
  const plan = planReconduction(
    [
      tp('SEANCE-W-SA-00', '2026-09-09', 'A'), tp('SEANCE-W-SA-02', '2026-09-23', 'A'),
      tp('SEANCE-W-SB-01', '2026-09-16', 'B'), tp('SEANCE-W-SB-03', '2026-09-30', 'B'),
    ],
    '2027-02-07',
    14,
  );
  assert.deepEqual(
    plan.map((p) => [p.sousGroupe, p.recurrence, p.jour, p.weeks]),
    [['A', 'quinzaine', '2027-02-10', 7], ['B', 'quinzaine', '2027-02-17', 7]],
  );
});
