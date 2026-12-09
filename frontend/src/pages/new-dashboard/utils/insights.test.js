import { test } from 'node:test';
import assert from 'node:assert/strict';
import { categoriesOverAverage, headline, joinNames, savingsRate, topDay } from './insights.js';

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

test('dia que mais gastou ignora dias que ainda nao chegaram', () => {
  const day = topDay([
    { date: '2026-12-05', amount: 50 },
    { date: '2026-12-07', amount: 150 },
    { date: '2026-12-13', amount: null },
  ]);
  assert.equal(day.date, '2026-12-07');
  assert.equal(topDay([{ date: '2026-12-01', amount: 0 }]), null);
});

test('sobra, categorias acima da media e nomes', () => {
  assert.equal(savingsRate(1000, 790), 21);
  assert.equal(savingsRate(0, 10), null);
  assert.deepEqual(categoriesOverAverage([{ name: 'Lazer', total: 380, average: 340 }, { name: 'Mercado', total: 10, average: 50 }]), ['Lazer']);
  assert.equal(joinNames(['A', 'B', 'C']), 'A, B e C');
});
