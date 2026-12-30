// Investimentos de um ano, mês a mês: aportado, dividendos, valorização e patrimônio.
// Usado por:
//   - pages/accounts-and-banks/components/YearTabs.jsx
//   - pages/dashboard/components/InvestmentsStrip.jsx

const equityOf = (p) => (p ? (p.current || 0) + (p.cash || 0) : 0);

/** `evolution` vem de /investments/profit-evolution e `dividendsByMonth` de /dividends/summary. Null sem dados no ano. */
export function yearInvestments(evolution, dividendsByMonth, year) {
  const first = evolution.findIndex((p) => p.year === year);
  if (first < 0) return null;
  // Sem mes anterior, a carteira nasceu neste ano: parte de zero.
  let before = evolution[first - 1];
  const start = equityOf(before);
  const months = evolution
    .filter((p) => p.year === year)
    .map((p) => {
      const contributed = p.contributed - (before?.contributed || 0);
      const growth = equityOf(p) - equityOf(before) - contributed;
      before = p;
      const dividends = dividendsByMonth.find((d) => d.year === year && d.month === p.month)?.total || 0;
      return { month: p.month, contributed, growth, dividends, equity: equityOf(p) };
    });
  const sum = (key) => months.reduce((total, m) => total + m[key], 0);
  return {
    months,
    start,
    end: months[months.length - 1].equity,
    contributed: sum('contributed'),
    growth: sum('growth'),
    dividends: sum('dividends'),
  };
}
