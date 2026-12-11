import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldRecheckAuth, sameUser } from './authEvents.js';

test('coming back to a tab (SIGNED_IN for the same person) does not recheck', () => {
  assert.equal(shouldRecheckAuth('SIGNED_IN', 'u1', 'u1'), false);
});

test('a real sign-in, a different person, sign-out and profile or MFA changes do recheck', () => {
  assert.equal(shouldRecheckAuth('SIGNED_IN', 'u1', null), true);
  assert.equal(shouldRecheckAuth('SIGNED_IN', 'u2', 'u1'), true);
  assert.equal(shouldRecheckAuth('SIGNED_IN', undefined, 'u1'), true);
  for (const e of ['SIGNED_OUT', 'USER_UPDATED', 'MFA_CHALLENGE_VERIFIED']) assert.equal(shouldRecheckAuth(e, 'u1', 'u1'), true, e);
});

test('token refreshes and other events never recheck', () => {
  for (const e of ['TOKEN_REFRESHED', 'INITIAL_SESSION', 'PASSWORD_RECOVERY']) assert.equal(shouldRecheckAuth(e, 'u1', 'u1'), false, e);
});

test('the same user is recognised, a changed one is not', () => {
  assert.equal(sameUser({ id: 'a', role: 'admin' }, { id: 'a', role: 'admin' }), true);
  assert.equal(sameUser({ id: 'a', role: 'admin' }, { id: 'a', role: 'supervisor' }), false);
  assert.equal(sameUser(null, { id: 'a' }), false);
  assert.equal(sameUser(null, null), true);
});
