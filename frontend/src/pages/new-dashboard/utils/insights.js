// Contas do Novo dashboard em cima da resposta de /dashboard/insights: manchete, dia que mais gastou, sobra e categorias.
// Usado por:
//   - pages/new-dashboard/NewDashboard.jsx
//   - pages/new-dashboard/components/CategoriesCard.jsx
//   - pages/new-dashboard/components/DailyHeatmapCard.jsx
//   - pages/new-dashboard/components/LeftoverHistoryCard.jsx

/** % da renda que sobrou (null sem renda). */
export function savingsRate(income, expense) {
  if (!income) return null;
  return ((income - expense) / income) * 100;
}

/**
 * Manchete do mês: compara o que saiu até hoje com o mesmo dia do mês passado.
 * Devolve as partes da frase para a tela destacar o número.
 */
export function headline({ period, spent_change_pct: change, income, projected_spent: projected }) {
  if (!period.is_current) {
    const left = income - projected;
    return left >= 0
      ? { lead: 'Neste mês sobraram', highlight: null, value: left, tail: 'da renda.', tone: 'good' }
      : { lead: 'Neste mês faltaram', highlight: null, value: -left, tail: 'para fechar as contas.', tone: 'bad' };
  }
  if (change == null || period.elapsed_days === 0) {
    return { lead: 'O mês está começando.', highlight: null, tail: '', tone: 'neutral' };
  }
  const pct = Math.round(Math.abs(change));
  if (pct < 5) {
    return { lead: 'Você está gastando no mesmo ritmo do mês passado.', highlight: null, tail: '', tone: 'neutral' };
  }
  return change > 0
    ? { lead: 'Este mês está saindo mais caro: você gastou', highlight: `${pct}% mais rápido`, tail: 'que no mês passado.', tone: 'bad' }
    : { lead: 'Este mês está saindo mais barato: você gastou', highlight: `${pct}% mais devagar`, tail: 'que no mês passado.', tone: 'good' };
}

/** O dia do mês com mais gasto (null se nenhum dia teve gasto); ignora os dias que ainda não chegaram. */
export function topDay(heatmap) {
  return heatmap.reduce((best, d) => (d.amount > 0 && (!best || d.amount > best.amount) ? d : best), null);
}

/** Categorias que já passaram da média do mês inteiro. */
export function categoriesOverAverage(categories) {
  return categories.filter((c) => c.average > 0 && c.total > c.average).map((c) => c.name);
}

/** "a, b e c" */
export function joinNames(names) {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
}
