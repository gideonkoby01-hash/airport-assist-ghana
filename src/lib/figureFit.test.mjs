import test from 'node:test';
import assert from 'node:assert/strict';
import { figureUnits } from './figureFit.js';

test('a longer amount is wider, so its tile sets a smaller size', () => {
  assert.ok(figureUnits('GHS 1,250.00') > figureUnits('GHS 0.00'));
  assert.ok(figureUnits('GHS 125,000.00') > figureUnits('GHS 1,250.00'));
});

test('counts and other values are narrow and never zero', () => {
  assert.equal(figureUnits(0), 2);
  assert.ok(figureUnits('128') >= 2);
  assert.ok(figureUnits(undefined) >= 2);
});
