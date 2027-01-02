// Contas do Dashboard em cima das respostas de /dashboard/insights: % da renda guardada e totais do ano.
// Usado por:
//   - app/pages.test.jsx
//   - pages/dashboard/components/LeftoverHistoryCard.jsx
//   - pages/dashboard/components/MonthSummary.jsx
//   - pages/dashboard/components/MonthView.jsx
//   - pages/dashboard/components/YearPaceCard.jsx
//   - pages/dashboard/components/YearSummary.jsx
//   - pages/dashboard/components/YearView.jsx

import { fmt } from '../../../shared/utils/format.js';

/** % da renda que sobrou (null sem renda). */
export function savingsRate(income, expense) {
  if (!income) return null;
  return ((income - expense) / income) * 100;
}

/** "+23%" ou "−5%". */
export function pctText(value) {
  return `${value >= 0 ? '+' : '−'}${Math.round(Math.abs(value))}%`;
}

/** Nota do resumo: "sobra 67% da renda", "sobrou 67% da renda" ou o motivo de faltar. Vazia sem renda. */
export function incomeShareText(leftover, income, closed, invested = 0) {
  if (!(income > 0)) return '';
  // Faltou so' por causa do investido: o gasto em si coube na renda.
  if (leftover < 0) return leftover + invested >= 0 ? 'investiu mais do que sobrou' : 'gasto maior que a renda';
  return `${closed ? 'sobrou' : 'sobra'} ${Math.round((leftover / income) * 100)}% da renda`;
}

/** Soma dos meses do ano. "Sobrou" desconta o investido, que tem o card dele. */
export function yearTotals(months) {
  const sum = (key) => months.reduce((total, m) => total + m[key], 0);
  const income = sum('income');
  const expense = sum('expense');
  const invested = sum('invested');
  return { income, expense, invested, leftover: leftoverOf({ income, expense, invested }) };
}

export function leftoverOf({ income, expense, invested }) {
  return income - expense - invested;
}

const changePct = (value, before) => (before > 0 ? ((value - before) / before) * 100 : null);

// Valor do periodo anterior e a diferenca; `goodUp`: subir e' bom (renda) ou ruim (gasto).
function comparison(label, value, before, goodUp) {
  const change = changePct(value, before);
  if (change == null) return [];
  const rounded = Math.round(change);
  return [
    { label, value: fmt(before) },
    { label: 'Diferença', value: pctText(change), tone: rounded === 0 ? '' : rounded > 0 === goodUp ? 'pos' : 'neg' },
  ];
}

/** Topo do detalhe de "Entrou" e "Saiu" do mes: o previsto (so' no mes atual) e o mes anterior. */
export function monthFacts(insights, kind) {
  if (!insights) return [];
  const isIncome = kind === 'income';
  const open = insights.period.is_current;
  const value = isIncome ? insights.income : insights.spent;
  const before = isIncome ? insights.income_previous : insights.cumulative?.previous?.at(-1);
  if (!open) return [{ label: 'Total do mês', value: fmt(value) }, ...comparison('Mês anterior', value, before, isIncome)];
  // Mes pela metade nao se compara em % com um mes inteiro: mostra so' o valor do anterior.
  return [
    { label: 'Até hoje', value: fmt(value) },
    { label: 'Previsto no mês', value: fmt(isIncome ? insights.projected_income : insights.projected_spent) },
    ...(before > 0 ? [{ label: 'Mês passado inteiro', value: fmt(before) }] : []),
  ];
}

/** Topo do detalhe de um total do ano: media por mes e o ano anterior (mesmo periodo, se o ano esta' aberto). */
export function yearFacts(insights, key) {
  const months = insights?.months || [];
  if (months.length === 0 || key === 'leftover') return [];
  const total = yearTotals(months)[key];
  return [
    { label: 'Média por mês', value: fmt(total / months.length) },
    ...comparison(insights.is_current ? `Mesmo período de ${insights.year - 1}` : `Em ${insights.year - 1}`, total, insights.previous?.[key], key !== 'expense'),
  ];
}
