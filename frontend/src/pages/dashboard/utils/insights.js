// Contas do Dashboard em cima das respostas de /dashboard/insights: % da renda guardada e totais do ano.
// Usado por:
//   - app/pages.test.jsx
//   - pages/dashboard/components/LeftoverHistoryCard.jsx
//   - pages/dashboard/components/MonthSummary.jsx
//   - pages/dashboard/components/YearPaceCard.jsx
//   - pages/dashboard/components/YearSummary.jsx
//   - pages/dashboard/components/YearView.jsx

/** % da renda que sobrou (null sem renda). */
export function savingsRate(income, expense) {
  if (!income) return null;
  return ((income - expense) / income) * 100;
}

/** "+23%" ou "−5%". */
export function pctText(value) {
  return `${value >= 0 ? '+' : '−'}${Math.round(Math.abs(value))}%`;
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
