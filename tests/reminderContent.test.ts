import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Emd, Session } from '../shared/types';
import { buildEdtReminders, buildEmdReminders, buildResourceReminders, reminderDedupKey } from '../server/reminderContent';
import { translateNotificationMessage } from '../src/utils/notificationText';

const longDate = (iso: string) => iso;
const session = (id: string, enseignantId: string, extra: Partial<Session> = {}): Session =>
  ({
    id, enseignantId, enseignantNom: `Dr ${enseignantId}`, moduleId: 'M1', moduleIntitule: 'Réseaux', type: 'TD',
    groupeId: 'G1', groupeLibelle: 'G1', salleCode: 'S12', statut: 'publiee', jour: '2026-12-06',
    creneau: { debut: '08:00', fin: '09:30' }, ...extra,
  }) as Session;

test('timetable reminder: one mail per teacher, cancellations listed, drafts ignored', () => {
  const mails = buildEdtReminders({
    sessions: [
      session('S1', 'T1'),
      session('S2', 'T1', { statut: 'annulee', jour: '2026-12-07' }),
      session('S3', 'T2', { statut: 'brouillon' }),
    ],
    weekStart: '2026-12-06',
    names: new Map([['T1', 'Dr. Haddad']]),
    longDate,
  });
  assert.equal(mails.length, 1);
  assert.equal(mails[0].teacherNom, 'Dr. Haddad');
  assert.equal(mails[0].details.length, 2);
  assert.match(mails[0].details[1], /ANNULÉE/);
  assert.equal(mails[0].notificationMessage, 'Semaine du 2026-12-06 : 1 séance(s) prévue(s), 1 annulée(s).');
  assert.equal(
    translateNotificationMessage(mails[0].notificationMessage, 'en'),
    'Week of 2026-12-06: 1 session(s) scheduled, 1 cancelled.',
  );
});

test('EMD reminder: only published upcoming exams, grouped by supervisor', () => {
  const emd = (id: string, jour: string, surveillants: string[], statut: Emd['statut'] = 'publiee') =>
    ({ id, jour, surveillants, surveillantsNoms: surveillants.map((s) => `Nom ${s}`), statut, moduleIntitule: 'Réseaux',
       sectionLabel: 'L3', salles: ['A1'], effectif: 40, creneau: { debut: '09:00', fin: '10:30' } }) as unknown as Emd;
  const mails = buildEmdReminders({
    emds: [emd('E1', '2026-12-10', ['T1', 'T2']), emd('E2', '2026-12-01', ['T1']), emd('E3', '2026-12-12', ['T1'], 'brouillon')],
    today: '2026-12-05',
    names: new Map(),
    longDate,
  });
  assert.deepEqual(mails.map((m) => [m.teacherNom, m.details.length]), [['Nom T1', 1], ['Nom T2', 1]]);
  assert.match(translateNotificationMessage(mails[0].notificationMessage, 'ar'), /حراسة/);
});

test('resource reminder: only modules without any resource', () => {
  const mails = buildResourceReminders({
    sessions: [
      { enseignantId: 'T1', enseignantNom: 'Dr A', moduleId: 'M1', moduleIntitule: 'Réseaux' },
      { enseignantId: 'T1', enseignantNom: 'Dr A', moduleId: 'M2', moduleIntitule: 'Bases de données' },
      { enseignantId: 'T2', enseignantNom: 'Dr B', moduleId: 'M2', moduleIntitule: 'Bases de données' },
    ],
    resourceCountByModule: new Map([['M2', 3]]),
    names: new Map(),
  });
  assert.equal(mails.length, 1);
  assert.equal(mails[0].teacherId, 'T1');
  assert.equal(mails[0].subject, 'Aucune ressource déposée en Réseaux');
  assert.equal(translateNotificationMessage(mails[0].notificationMessage, 'en'), 'No resource uploaded for: Réseaux.');
});

test('dedup key is per type and per day', () => {
  assert.equal(reminderDedupKey('emd', '2026-12-05'), 'relance_emd_2026-12-05');
});
