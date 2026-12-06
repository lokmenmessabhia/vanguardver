import assert from 'node:assert/strict';
import test from 'node:test';
import ExcelJS from 'exceljs';
import { parseAttendanceWorkbook } from '../server/services/attendanceSheet.js';

const roster = [
  { id: 'ETU-1', nom: 'Amine Benali' },
  { id: 'ETU-2', nom: 'Sara Khelifi' },
  { id: 'ETU-3', nom: 'Yacine Boudiaf (dette)' },
];

async function workbook(rows: (string | null)[][], header = ['Prénom', 'Nom', 'Présence (oui/non)', 'ID']): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Appel');
  ws.addRow(header);
  rows.forEach((r) => ws.addRow(r));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

test('import Excel : oui / non par identifiant', async () => {
  const file = await workbook([
    ['Amine', 'Benali', 'oui', 'ETU-1'],
    ['Sara', 'Khelifi', 'NON', 'ETU-2'],
  ]);
  const { records, ignored } = await parseAttendanceWorkbook(file, roster);
  assert.deepEqual(records, [
    { etudiantId: 'ETU-1', statut: 'present' },
    { etudiantId: 'ETU-2', statut: 'absent' },
  ]);
  assert.equal(ignored.length, 0);
});

test('import Excel : sans colonne ID, rapprochement par prénom et nom (accents et dette ignorés)', async () => {
  const file = await workbook([['yacine', 'BOUDIAF', 'yes'], ['Amine', 'Bénali', 'no']], ['Prénom', 'Nom', 'Présence']);
  const { records } = await parseAttendanceWorkbook(file, roster);
  assert.deepEqual(records, [
    { etudiantId: 'ETU-3', statut: 'present' },
    { etudiantId: 'ETU-1', statut: 'absent' },
  ]);
});

test('import Excel : étudiant inconnu, valeur invalide et doublon sont signalés', async () => {
  const file = await workbook([
    ['Inconnu', 'Personne', 'oui', ''],
    ['Amine', 'Benali', 'peut-être', 'ETU-1'],
    ['Sara', 'Khelifi', 'oui', 'ETU-2'],
    ['Sara', 'Khelifi', 'non', 'ETU-2'],
  ]);
  const { records, ignored } = await parseAttendanceWorkbook(file, roster);
  assert.deepEqual(records, [{ etudiantId: 'ETU-2', statut: 'present' }]);
  assert.equal(ignored.length, 3);
});
