// Períodos do filtro de Movimentações (este mês, mês passado, este ano, ano passado, desde o início).
// Usado por:
//   - app/pages.test.jsx
//   - pages/investments/movements/Movements.jsx

// Sem importar format.js: este arquivo roda tambem nos testes do Node (imports sem extensao).
const MONTH_NAMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

const pad = (n) => String(n).padStart(2, '0');
export const monthKey = (year, month) => `${year}-${pad(month)}`;

/**
 * Lista dos periodos relativa a `today` (Date). Cada um traz:
 * - `contains(isoDate)`: se a data (YYYY-MM-DD) cai no periodo;
 * - `suffix`: complemento dos rotulos ("em dezembro", "em 2025", "desde o início");
 * - `chartYears`: anos mostrados no grafico (null = todos os meses com operacao);
 * - `monthly`: periodo de um mes so' (no grafico, o mes fica destacado).
 */
export function buildPeriods(today) {
  const year = today.getFullYear();
  const month = today.getMonth() + 1;
  const prev = month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
  const thisMonth = monthKey(year, month);
  const lastMonth = monthKey(prev.year, prev.month);
  return [
    {
      key: 'month',
      label: 'Este mês',
      suffix: `em ${MONTH_NAMES[month - 1]}`,
      contains: (date) => date.startsWith(thisMonth),
      chartYears: [year],
      monthly: thisMonth,
    },
    {
      key: 'lastMonth',
      label: 'Mês passado',
      suffix: `em ${MONTH_NAMES[prev.month - 1]}`,
      contains: (date) => date.startsWith(lastMonth),
      chartYears: [prev.year],
      monthly: lastMonth,
    },
    { key: 'year', label: 'Este ano', suffix: `em ${year}`, contains: (date) => date.startsWith(String(year)), chartYears: [year] },
    {
      key: 'lastYear',
      label: 'Ano passado',
      suffix: `em ${year - 1}`,
      contains: (date) => date.startsWith(String(year - 1)),
      chartYears: [year - 1],
    },
    { key: 'all', label: 'Desde o início', suffix: 'desde o início', contains: () => true, chartYears: null },
  ];
}

/**
 * Meses do grafico: os 12 de cada ano de `chartYears` ou, sem anos, do mes da
 * primeira operacao ate o mes de `today`. Devolve [{ key: 'YYYY-MM', year, month }].
 */
export function chartMonths(period, dates, today) {
  const months = [];
  if (period.chartYears) {
    period.chartYears.forEach((y) => {
      for (let m = 1; m <= 12; m += 1) months.push({ key: monthKey(y, m), year: y, month: m });
    });
    return months;
  }
  if (dates.length === 0) return months;
  const first = dates.reduce((a, b) => (a < b ? a : b));
  let y = Number(first.slice(0, 4));
  let m = Number(first.slice(5, 7));
  const endY = today.getFullYear();
  const endM = today.getMonth() + 1;
  while (y < endY || (y === endY && m <= endM)) {
    months.push({ key: monthKey(y, m), year: y, month: m });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return months;
}
