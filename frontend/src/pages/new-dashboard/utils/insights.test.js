import { test } from 'node:test';
import assert from 'node:assert/strict';
import { categoriesOverAverage, headline, joinNames, projectionCurves, savingsRate, weekendShare } from './insights.js';

const period = { days_in_month: 31, elapsed_days: 9, is_current: true };

test('manchete compara com o mesmo dia do mes passado', () => {
  const h = headline({ period, spent_change_pct: 63.2, income: 9850, projected_spent: 5952 });
  assert.equal(h.highlight, '63% mais rápido');
  assert.equal(h.tone, 'bad');
  assert.equal(headline({ period, spent_change_pct: -20, income: 1, projected_spent: 0 }).highlight, '20% mais devagar');
  assert.equal(headline({ period, spent_change_pct: 2, income: 1, projected_spent: 0 }).highlight, null);
});

test('manchete de mes fechado fala da sobra', () => {
  const h = headline({ period: { ...period, is_current: false }, spent_change_pct: 10, income: 1000, projected_spent: 800 });
  assert.equal(h.value, 200);
  assert.equal(h.tone, 'good');
});

test('projecao soma o ritmo e o programado no dia em que vence', () => {
  const curves = projectionCurves({
    period: { days_in_month: 5, elapsed_days: 2, is_current: true },
    cumulative: { current: [10, 30], previous: [5, 10, 15, 20, 25] },
    scheduled: [{ date: '2026-12-04', amount: 100 }],
    pace: { current: 20, previous: 5 },
    income: 150,
  });
  assert.deepEqual(curves.atCurrentPace, [30, 50, 170, 190]);
  assert.deepEqual(curves.atPreviousPace, [30, 35, 140, 145]);
  assert.equal(curves.crossDay, 4);
});

test('fins de semana ignoram dias que ainda nao chegaram', () => {
  const share = weekendShare([
    { date: '2026-12-05', amount: 50 }, // sabado
    { date: '2026-12-07', amount: 150 }, // segunda
    { date: '2026-12-13', amount: null }, // domingo futuro
  ]);
  assert.equal(share, 25);
  assert.equal(weekendShare([]), null);
});

test('sobra, categorias acima da media e nomes', () => {
  assert.equal(savingsRate(1000, 790), 21);
  assert.equal(savingsRate(0, 10), null);
  assert.deepEqual(categoriesOverAverage([{ name: 'Lazer', total: 380, average: 340 }, { name: 'Mercado', total: 10, average: 50 }]), ['Lazer']);
  assert.equal(joinNames(['A', 'B', 'C']), 'A, B e C');
});
