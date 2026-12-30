import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createCitizenSession,
  hashPassword,
  revokeCitizenSession,
  verifyCitizenSession,
  verifyPassword,
} from './auth';

test('Citizen Auth: password hashing and verification', () => {
  const hash = hashPassword('SecurePass123');
  assert.equal(verifyPassword('SecurePass123', hash), true);
  assert.equal(verifyPassword('WrongPass', hash), false);
});

test('Citizen Auth: session creation, cookie extraction, and revocation', () => {
  const session = createCitizenSession('CIT-TEST-1', 'citizen@example.com');
  const cookieHeader = `jansetu_citizen_session=${encodeURIComponent(session.token)}`;

  const verified = verifyCitizenSession(cookieHeader);
  assert.ok(verified);
  assert.equal(verified?.citizenId, 'CIT-TEST-1');
  assert.equal(verified?.email, 'citizen@example.com');

  revokeCitizenSession(cookieHeader);
  assert.equal(verifyCitizenSession(cookieHeader), null);
});
