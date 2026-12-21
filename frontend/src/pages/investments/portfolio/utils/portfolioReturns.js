// Rentabilidade da carteira pelo método de cotas (aportes não contam como ganho), comparada ao CDI.
// Usado por:
//   - app/pages.test.jsx
//   - pages/investments/portfolio/Portfolio.jsx
//   - pages/investments/portfolio/components/EvolutionCard.jsx

/**
 * Periodos do card de evolucao. `months(evolution, today)` devolve os indices
 * da serie mensal que entram no periodo.
 */
export const EVOLUTION_PERIODS = [
  { key: '12m', label: '12 meses', months: (evo) => evo.map((_, i) => i).slice(-12) },
  { key: 'year', label: 'Este ano', months: (evo, today) => indicesOfYear(evo, today.getFullYear()) },
  { key: 'lastYear', label: 'Ano passado', months: (evo, today) => indicesOfYear(evo, today.getFullYear() - 1) },
  { key: 'all', label: 'Desde o início', months: (evo) => evo.map((_, i) => i) },
];

function indicesOfYear(evolution, year) {
  return evolution.map((p, i) => (p.year === year ? i : -1)).filter((i) => i >= 0);
}

// Patrimonio no fim do mes: valor dos ativos + caixa parado nas corretoras.
export function equityOf(point) {
  return (point.current || 0) + (point.cash || 0);
}

/**
 * Rentabilidade de cada mes pelo metodo de cotas (Dietz modificado):
 *   r = (V_fim - V_inicio - A) / (V_inicio + A/2)
 * onde A e' o que entrou menos o que saiu no mes (aporte liquido), suposto no
 * meio do mes. O primeiro mes da serie nao tem inicio para comparar: vira null.
 * Um mes com base zero (carteira vazia) tambem fica null.
 */
export function monthlyReturns(evolution) {
  return evolution.map((point, i) => {
    if (i === 0) return null;
    const previous = evolution[i - 1];
    const start = equityOf(previous);
    const flow = (point.contributed || 0) - (previous.contributed || 0);
    const base = start + flow / 2;
    if (base <= 0) return null;
    return (equityOf(point) - start - flow) / base;
  });
}

// Acumulado de uma lista de rentabilidades (decimais); mes sem dado conta como zero.
export function accumulate(returns) {
  let factor = 1;
  return returns.map((r) => {
    factor *= 1 + (r || 0);
    return factor - 1;
  });
}

/**
 * Serie do grafico "Rentabilidade x CDI" de um periodo: um ponto por mes com o
 * acumulado da carteira e do CDI desde o inicio do periodo, em percentual.
 * `cdi` de cada ponto vem do backend ja em percentual no mes.
 */
export function returnsSeries(evolution, indices) {
  const own = monthlyReturns(evolution);
  const months = indices.map((i) => evolution[i]);
  const portfolio = accumulate(indices.map((i) => own[i]));
  const cdi = accumulate(months.map((p) => (p.cdi == null ? null : p.cdi / 100)));
  const hasCdi = months.some((p) => p.cdi != null);
  return months.map((p, n) => ({
    year: p.year,
    month: p.month,
    portfolio: portfolio[n] * 100,
    cdi: hasCdi ? cdi[n] * 100 : null,
  }));
}
