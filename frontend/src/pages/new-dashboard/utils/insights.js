// Contas do Novo dashboard em cima da resposta de /dashboard/insights: manchete, projeção do mês, fins de semana e sobra.
// Usado por:
//   - pages/new-dashboard/NewDashboard.jsx
//   - pages/new-dashboard/components/CategoriesCard.jsx
//   - pages/new-dashboard/components/DailyHeatmapCard.jsx
//   - pages/new-dashboard/components/LeftoverHistoryCard.jsx
//   - pages/new-dashboard/components/PaceCard.jsx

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

/**
 * Curvas do "Ritmo do mês": o acumulado até hoje e duas projeções até o fim do
 * mês (no ritmo atual e no do mês passado), com o que está programado caindo
 * no dia em que vence. `crossDay` é o dia em que a projeção atual passa da renda prevista.
 */
export function projectionCurves({ period, cumulative, scheduled, pace, income: received, projected_income: projectedIncome }) {
  const income = projectedIncome ?? received;
  const days = period.days_in_month;
  const elapsed = period.elapsed_days;
  const actual = cumulative.current;
  const start = actual.length ? actual[actual.length - 1] : 0;
  const scheduledByDay = {};
  scheduled.forEach((s) => {
    const day = Number(s.date.slice(8, 10));
    scheduledByDay[day] = (scheduledByDay[day] || 0) + s.amount;
  });

  const project = (dailyPace) => {
    const points = [start];
    let running = start;
    for (let day = elapsed + 1; day <= days; day += 1) {
      running += dailyPace + (scheduledByDay[day] || 0);
      points.push(running);
    }
    return points;
  };

  const atCurrentPace = period.is_current ? project(pace.current) : [];
  const atPreviousPace = period.is_current ? project(pace.previous) : [];
  const crossIndex = atCurrentPace.findIndex((v) => income > 0 && v > income);
  return {
    actual,
    previous: cumulative.previous,
    atCurrentPace,
    atPreviousPace,
    // índice 0 da projeção é o dia de hoje
    crossDay: crossIndex > 0 ? elapsed + crossIndex : null,
  };
}

/** Parte do dia a dia que cai em sábado e domingo (0 a 100), só com dias que já passaram. */
export function weekendShare(heatmap) {
  let total = 0;
  let weekend = 0;
  heatmap.forEach((d) => {
    if (d.amount == null) return;
    total += d.amount;
    const weekday = new Date(`${d.date}T00:00:00`).getDay();
    if (weekday === 0 || weekday === 6) weekend += d.amount;
  });
  return total > 0 ? (weekend / total) * 100 : null;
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
