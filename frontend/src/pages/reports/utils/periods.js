// Períodos prontos dos relatórios (este mês, últimos 3 meses...) e conversão de/para datas ISO.
// Usado por:
//   - pages/reports/components/PeriodControls.jsx
//   - pages/reports/components/reports/OverviewReport.jsx
//   - pages/reports/components/reports/PortfolioReport.jsx
//   - pages/reports/components/reports/StatementReport.jsx
//   - pages/reports/hooks/useReportPeriod.js

const pad = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function presetRange(key, today = new Date()) {
  const y = today.getFullYear();
  const m = today.getMonth();
  const endOfMonth = (yy, mm) => new Date(yy, mm + 1, 0);
  switch (key) {
    case 'last-month':
      return { start: iso(new Date(y, m - 1, 1)), end: iso(endOfMonth(y, m - 1)) };
    case '3m':
      return { start: iso(new Date(y, m - 2, 1)), end: iso(endOfMonth(y, m)) };
    case '12m':
      return { start: iso(new Date(y, m - 11, 1)), end: iso(endOfMonth(y, m)) };
    case 'year':
      return { start: iso(new Date(y, 0, 1)), end: iso(new Date(y, 11, 31)) };
    case 'last-year':
      return { start: iso(new Date(y - 1, 0, 1)), end: iso(new Date(y - 1, 11, 31)) };
    default:
      return { start: iso(new Date(y, m, 1)), end: iso(endOfMonth(y, m)) };
  }
}

export const PRESETS = [
  { key: 'month', label: 'Este mês' },
  { key: 'last-month', label: 'Mês passado' },
  { key: '3m', label: '3 meses' },
  { key: '12m', label: '12 meses' },
  { key: 'year', label: 'Este ano' },
  { key: 'last-year', label: 'Ano passado' },
];

/** Qual preset corresponde a este de/até (ou null = personalizado). */
export function matchPreset(start, end) {
  return PRESETS.find((p) => {
    const r = presetRange(p.key);
    return r.start === start && r.end === end;
  })?.key;
}

export function periodText(start, end) {
  const f = (s) => new Date(`${s}T00:00:00`).toLocaleDateString('pt-BR');
  return `${f(start)} a ${f(end)}`;
}
