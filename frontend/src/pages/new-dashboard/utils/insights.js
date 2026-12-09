// Contas do Novo dashboard em cima da resposta de /dashboard/insights: % da renda guardada.
// Usado por: pages/new-dashboard/components/LeftoverHistoryCard.jsx

/** % da renda que sobrou (null sem renda). */
export function savingsRate(income, expense) {
  if (!income) return null;
  return ((income - expense) / income) * 100;
}
