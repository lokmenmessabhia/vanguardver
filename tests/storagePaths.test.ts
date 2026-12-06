import assert from 'node:assert/strict';
import test from 'node:test';
import { HttpError } from '../server/utils.js';
import {
  JUSTIFICATIONS_BUCKET,
  RESOURCES_BUCKET,
  bucketForObjectPath,
  normalizeObjectPath,
} from '../server/storagePaths.js';

test('normalizeObjectPath produit une clé Storage POSIX', () => {
  assert.equal(normalizeObjectPath('resources\\M1\\support.pdf'), 'resources/M1/support.pdf');
  assert.equal(normalizeObjectPath('/justifications/u1/just.pdf'), 'justifications/u1/just.pdf');
});

test('normalizeObjectPath refuse les remontées de dossier', () => {
  assert.throws(
    () => normalizeObjectPath('resources/../../secret'),
    (error: unknown) => error instanceof HttpError && error.status === 400,
  );
  assert.throws(
    () => normalizeObjectPath(''),
    (error: unknown) => error instanceof HttpError && error.status === 400,
  );
});

test('bucketForObjectPath route vers le bon bucket privé', () => {
  assert.equal(bucketForObjectPath('resources/M1/support.pdf'), RESOURCES_BUCKET);
  assert.equal(bucketForObjectPath('justifications/u1/just.pdf'), JUSTIFICATIONS_BUCKET);
  assert.throws(
    () => bucketForObjectPath('autre/fichier.pdf'),
    (error: unknown) => error instanceof HttpError && error.status === 400,
  );
});
