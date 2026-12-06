import assert from 'node:assert/strict';
import test from 'node:test';
import { HttpError } from '../server/utils.js';
import { issueSignedToken, verifySignedToken } from '../server/services/qrToken.js';

process.env.QR_SECRET = 'unit-test-qr-secret';

function isHttpError(status: number) {
  return (error: unknown) => error instanceof HttpError && error.status === status;
}

test('un jeton QR signé est vérifiable et conserve la séance', () => {
  const { token, payload } = issueSignedToken('SEANCE-42');
  const verified = verifySignedToken(token);
  assert.equal(verified.sid, 'SEANCE-42');
  assert.equal(verified.jti, payload.jti);
  assert.ok(verified.exp > Date.now());
});

test('un jeton falsifié est refusé avec 401', () => {
  const { token } = issueSignedToken('SEANCE-42');
  const tampered = `${token.slice(0, -1)}${token.endsWith('A') ? 'B' : 'A'}`;
  assert.throws(() => verifySignedToken(tampered), isHttpError(401));
  assert.throws(() => verifySignedToken('not-a-token'), isHttpError(401));
});

test('un jeton expiré est refusé avec 409', () => {
  const { token } = issueSignedToken('SEANCE-42', -1);
  assert.throws(() => verifySignedToken(token), isHttpError(409));
});

test('une signature produite avec un autre secret est refusée', () => {
  const { token } = issueSignedToken('SEANCE-42');
  process.env.QR_SECRET = 'another-secret';
  try {
    assert.throws(() => verifySignedToken(token), isHttpError(401));
  } finally {
    process.env.QR_SECRET = 'unit-test-qr-secret';
  }
});
