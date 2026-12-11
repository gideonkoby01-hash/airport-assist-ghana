import test from 'node:test';
import assert from 'node:assert/strict';
import { markSignIn, visitHasEnded, clearVisitFlags } from './staySignedIn.js';

const memory = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
};

test('staying signed in never ends the sign-in', () => {
  const local = memory(), session = memory();
  markSignIn(local, session, true);
  assert.equal(visitHasEnded(local, session), false);
  assert.equal(visitHasEnded(local, memory()), false, 'even in a new browser session');
});

test('a one-visit sign-in lasts while the browser stays open and ends when it is closed', () => {
  const local = memory(), session = memory();
  markSignIn(local, session, false);
  assert.equal(visitHasEnded(local, session), false, 'same visit (reloads keep the short-term marker)');
  assert.equal(visitHasEnded(local, memory()), true, 'browser closed and reopened: the short-term marker is gone');
});

test('choosing to stay signed in later cancels an earlier one-visit sign-in, and clearing forgets it', () => {
  const local = memory(), session = memory();
  markSignIn(local, session, false);
  markSignIn(local, memory(), true);
  assert.equal(visitHasEnded(local, memory()), false);
  markSignIn(local, session, false);
  clearVisitFlags(local, session);
  assert.equal(visitHasEnded(local, memory()), false);
});

test('a refusing browser never throws and never ends a sign-in', () => {
  const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); }, removeItem: () => { throw new Error('blocked'); } };
  markSignIn(broken, broken, false);
  assert.equal(visitHasEnded(broken, broken), false);
  clearVisitFlags(broken, broken);
  assert.equal(visitHasEnded(undefined, undefined), false);
});
