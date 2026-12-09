import test from 'node:test';
import assert from 'node:assert/strict';
import { EVOLUTION_PERIODS, accumulate, monthlyReturns, returnsSeries } from './portfolioReturns.js';

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test('aporte nao conta como ganho', () => {
  const evo = [
    { year: 2026, month: 1, current: 100, cash: 0, contributed: 100 },
    // aportou 100 e a carteira foi a 200: rendeu zero
    { year: 2026, month: 2, current: 200, cash: 0, contributed: 200 },
  ];
  assert.equal(monthlyReturns(evo)[0], null);
  close(monthlyReturns(evo)[1], 0);
});

test('rendimento sem aporte e com aporte no meio do mes', () => {
  const evo = [
    { year: 2026, month: 1, current: 1000, cash: 0, contributed: 1000 },
    { year: 2026, month: 2, current: 1010, cash: 0, contributed: 1000 },
    { year: 2026, month: 3, current: 1515, cash: 0, contributed: 1500 },
  ];
  const r = monthlyReturns(evo);
  close(r[1], 0.01);
  // (1515 - 1010 - 500) / (1010 + 250)
  close(r[2], 5 / 1260);
});

test('caixa entra no patrimonio', () => {
  const evo = [
    { year: 2026, month: 1, current: 900, cash: 100, contributed: 1000 },
    { year: 2026, month: 2, current: 920, cash: 100, contributed: 1000 },
  ];
  close(monthlyReturns(evo)[1], 0.02);
});

test('acumulado encadeia os meses', () => {
  const acc = accumulate([0.1, null, 0.1]);
  close(acc[0], 0.1);
  close(acc[1], 0.1);
  close(acc[2], 0.21);
});

test('serie do periodo comeca do zero e traz o CDI acumulado', () => {
  const evo = [
    { year: 2025, month: 12, current: 1000, cash: 0, contributed: 1000, cdi: 1 },
    { year: 2026, month: 1, current: 1010, cash: 0, contributed: 1000, cdi: 1 },
    { year: 2026, month: 2, current: 1030.2, cash: 0, contributed: 1000, cdi: 1 },
  ];
  const year = EVOLUTION_PERIODS.find((p) => p.key === 'year');
  const indices = year.months(evo, new Date(2026, 1, 10));
  assert.deepEqual(indices, [1, 2]);
  const series = returnsSeries(evo, indices);
  close(series[0].portfolio, 1);
  close(series[1].portfolio, 3.02);
  close(series[1].cdi, 2.01);
});

test('sem CDI no cache, a linha do CDI fica vazia', () => {
  const evo = [
    { year: 2026, month: 1, current: 100, cash: 0, contributed: 100, cdi: null },
    { year: 2026, month: 2, current: 101, cash: 0, contributed: 100, cdi: null },
  ];
  assert.equal(returnsSeries(evo, [0, 1])[1].cdi, null);
});
