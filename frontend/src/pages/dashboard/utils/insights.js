// Contas do Dashboard em cima da resposta de /dashboard/insights: % da renda guardada.
// Usado por:
//   - app/pages.test.jsx
//   - pages/dashboard/components/LeftoverHistoryCard.jsx

/** % da renda que sobrou (null sem renda). */
export function savingsRate(income, expense) {
  if (!income) return null;
  return ((income - expense) / income) * 100;
}
