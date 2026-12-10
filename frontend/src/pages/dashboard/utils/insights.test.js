import { test } from 'node:test';
import assert from 'node:assert/strict';
import { savingsRate } from './insights.js';


test('sobra sobre a renda', () => {
  assert.equal(savingsRate(1000, 790), 21);
  assert.equal(savingsRate(0, 10), null);
});
