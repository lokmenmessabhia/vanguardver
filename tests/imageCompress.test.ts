import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatBytes, jpegFilename, scaledDimensions } from '../src/utils/imageCompress';
import { JUSTIFICATION_MAX_BYTES } from '../shared/justification';

test('scaledDimensions keeps ratio and never enlarges', () => {
  assert.deepEqual(scaledDimensions(4000, 3000, 1600), { width: 1600, height: 1200 });
  assert.deepEqual(scaledDimensions(3000, 4000, 1600), { width: 1200, height: 1600 });
  assert.deepEqual(scaledDimensions(800, 600, 1600), { width: 800, height: 600 });
});

test('jpegFilename swaps the extension', () => {
  assert.equal(jpegFilename('certificat.PNG'), 'certificat.jpg');
  assert.equal(jpegFilename('photo.medicale.jpeg'), 'photo.medicale.jpg');
  assert.equal(jpegFilename('scan'), 'scan.jpg');
});

test('formatBytes uses per-language units', () => {
  assert.equal(formatBytes(512 * 1024, 'en'), '512 KB');
  assert.equal(formatBytes(3 * 1024 * 1024, 'en'), '3 MB');
  assert.match(formatBytes(1536 * 1024, 'fr'), /^1,5 Mo$/);
});

test('justification limit is 2 MB', () => {
  assert.equal(JUSTIFICATION_MAX_BYTES, 2 * 1024 * 1024);
});
