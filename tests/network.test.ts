import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPublicBaseUrl, isLocalHostname } from '../server/network.js';

test('isLocalHostname reconnaît localhost et les adresses de loopback', () => {
  for (const host of ['localhost', 'LOCALHOST', '127.0.0.1', '127.1.2.3', '::1', '[::1]', '0.0.0.0']) {
    assert.equal(isLocalHostname(host), true, host);
  }
  assert.equal(isLocalHostname('192.168.1.20'), false);
  assert.equal(isLocalHostname('pui.example.edu'), false);
});

test('buildPublicBaseUrl remplace localhost par l’IPv4 LAN en gardant le port', () => {
  assert.equal(
    buildPublicBaseUrl({ configured: 'http://localhost:5173', lanIp: '192.168.1.20' }),
    'http://192.168.1.20:5173',
  );
  assert.equal(
    buildPublicBaseUrl({
      configured: 'http://localhost:5173',
      requestOrigin: 'http://localhost:5173',
      lanIp: '192.168.1.20',
    }),
    'http://192.168.1.20:5173',
  );
  assert.equal(
    buildPublicBaseUrl({ requestOrigin: 'http://localhost:3000', lanIp: '10.0.0.5' }),
    'http://10.0.0.5:3000',
  );
});

test('buildPublicBaseUrl privilégie une URL publique explicite', () => {
  assert.equal(
    buildPublicBaseUrl({
      configured: 'https://pui.example.edu',
      requestOrigin: 'http://localhost:5173',
      lanIp: '192.168.1.20',
    }),
    'https://pui.example.edu',
  );
});

test('buildPublicBaseUrl conserve une origine déjà accessible sur le réseau', () => {
  assert.equal(
    buildPublicBaseUrl({
      configured: 'http://localhost:5173',
      requestOrigin: 'http://192.168.1.20:5173',
      lanIp: '10.0.0.5',
    }),
    'http://192.168.1.20:5173',
  );
});

test('buildPublicBaseUrl retombe sur localhost sans IPv4 LAN', () => {
  assert.equal(buildPublicBaseUrl({ configured: 'http://localhost:5173' }), 'http://localhost:5173');
  assert.equal(buildPublicBaseUrl({}), 'http://localhost:5173');
});
