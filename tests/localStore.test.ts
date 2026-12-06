import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_RECENTS,
  readFavorites,
  readJson,
  readRecents,
  recordRecent,
  storageKey,
  toggleFavorite,
  type StorageLike,
} from '../src/utils/localStore.js';

function memoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

test('les favoris sont propres à chaque utilisateur et basculent', () => {
  const store = memoryStorage();
  assert.deepEqual(toggleFavorite('u1', 'R1', store), ['R1']);
  assert.deepEqual(toggleFavorite('u1', 'R2', store), ['R1', 'R2']);
  assert.deepEqual(toggleFavorite('u1', 'R1', store), ['R2']);
  assert.deepEqual(readFavorites('u2', store), []);
  assert.ok(store.data.has('vanguard:favorites:u1'));
  assert.equal(storageKey('favorites', 'u1'), 'vanguard:favorites:u1');
});

test('les récents remontent l’élément rouvert, sans doublon, bornés', () => {
  const store = memoryStorage();
  recordRecent('u1', 'A', 1000, store);
  recordRecent('u1', 'B', 2000, store);
  const list = recordRecent('u1', 'A', 3000, store);
  assert.deepEqual(list.map((r) => r.id), ['A', 'B']);
  for (let i = 0; i < MAX_RECENTS + 5; i += 1) recordRecent('u1', `X${i}`, 4000 + i, store);
  assert.equal(readRecents('u1', store).length, MAX_RECENTS);
  assert.equal(readRecents('u1', store)[0].id, `X${MAX_RECENTS + 4}`);
});

test('JSON corrompu, mauvais format, stockage absent ou plein : valeur par défaut, sans exception', () => {
  const store = memoryStorage();
  store.data.set('vanguard:favorites:u1', '{pas du json');
  assert.deepEqual(readFavorites('u1', store), []);
  store.data.set('vanguard:recents:u1', JSON.stringify([{ id: 1, at: 'x' }]));
  assert.deepEqual(readRecents('u1', store), []);
  assert.deepEqual(readFavorites('u1', null), []);
  assert.deepEqual(toggleFavorite('u1', 'R1', null), ['R1']);

  const full: StorageLike = {
    getItem: () => null,
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
    removeItem: () => undefined,
  };
  assert.deepEqual(toggleFavorite('u1', 'R1', full), ['R1']);
  const throwing: StorageLike = {
    getItem: () => {
      throw new Error('SecurityError');
    },
    setItem: () => undefined,
    removeItem: () => undefined,
  };
  assert.equal(readJson('k', 42, (v): v is number => typeof v === 'number', throwing), 42);
});
