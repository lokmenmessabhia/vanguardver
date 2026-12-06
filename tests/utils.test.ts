import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { HttpError, chunk, overlaps, safeJoin, sessionEnd, toMinutes } from '../server/utils.js';

test('toMinutes convertit une heure HH:MM en minutes', () => {
  assert.equal(toMinutes('08:00'), 480);
  assert.equal(toMinutes('09:30'), 570);
});

test('overlaps détecte les chevauchements et ignore les créneaux jointifs', () => {
  assert.equal(overlaps({ debut: '08:00', fin: '09:30' }, { debut: '09:00', fin: '10:00' }), true);
  assert.equal(overlaps({ debut: '09:00', fin: '10:00' }, { debut: '08:00', fin: '09:30' }), true);
  assert.equal(overlaps({ debut: '08:00', fin: '10:00' }, { debut: '08:30', fin: '09:00' }), true);
  // 09:30 est la fin du premier et le début du second : pas de conflit.
  assert.equal(overlaps({ debut: '08:00', fin: '09:30' }, { debut: '09:30', fin: '10:00' }), false);
  assert.equal(overlaps({ debut: '08:00', fin: '09:00' }, { debut: '10:00', fin: '11:00' }), false);
});

test('sessionEnd construit la fin de séance à partir du jour et du créneau', () => {
  const end = sessionEnd({ jour: '2026-12-03', creneau: { fin: '09:30' } });
  assert.equal(end.getFullYear(), 2026);
  assert.equal(end.getMonth(), 11);
  assert.equal(end.getDate(), 3);
  assert.equal(end.getHours(), 9);
  assert.equal(end.getMinutes(), 30);
});

test('safeJoin autorise un chemin interne et refuse une traversée', () => {
  const root = process.cwd();
  assert.equal(safeJoin(root, 'uploads/file.pdf'), path.join(root, 'uploads', 'file.pdf'));
  assert.throws(
    () => safeJoin(root, '../secret.txt'),
    (error: unknown) => error instanceof HttpError && error.status === 400,
  );
});

test('chunk découpe sans perdre d’élément', () => {
  const chunks = chunk([1, 2, 3, 4, 5], 2);
  assert.deepEqual(chunks, [[1, 2], [3, 4], [5]]);
});
