import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPeriods, chartMonths } from './periods.js';

const today = new Date(2026, 0, 15); // 15/01/2026
const byKey = Object.fromEntries(buildPeriods(today).map((p) => [p.key, p]));

test('mes passado em janeiro e dezembro do ano anterior', () => {
  assert.equal(byKey.lastMonth.monthly, '2025-12');
  assert.ok(byKey.lastMonth.contains('2025-12-31'));
  assert.ok(!byKey.lastMonth.contains('2026-01-02'));
  assert.equal(byKey.lastMonth.suffix, 'em dezembro');
});

test('anos e desde o inicio', () => {
  assert.ok(byKey.year.contains('2026-01-02'));
  assert.ok(byKey.lastYear.contains('2025-06-01'));
  assert.ok(!byKey.lastYear.contains('2026-06-01'));
  assert.ok(byKey.all.contains('2019-03-01'));
});

test('grafico de um ano tem 12 meses', () => {
  assert.equal(chartMonths(byKey.lastYear, [], today).length, 12);
});

test('desde o inicio vai do primeiro mes com operacao ate hoje', () => {
  const months = chartMonths(byKey.all, ['2025-11-20', '2025-12-01'], today);
  assert.deepEqual(
    months.map((m) => m.key),
    ['2025-11', '2025-12', '2026-01']
  );
});
