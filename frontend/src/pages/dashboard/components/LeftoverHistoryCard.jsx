// Card "Quanto sobra por mês" do Dashboard: entrou x saiu x investiu nos últimos 12 meses e a % da renda guardada; o mês atual (ainda aberto) aparece mas fica fora da % e do melhor mês.
// Usado por:
//   - pages/dashboard/components/MonthView.jsx
//   - pages/dashboard/components/YearView.jsx

import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fmt, monthLabel } from '../../../shared/utils/format';
import { CHART_COLORS } from '../../../shared/components/charts/theme';
import { seriesAnimation } from '../../../shared/components/charts/animation';
import { useMediaQuery } from '../../../shared/hooks/useMediaQuery';
import Skeleton from '../../../shared/components/feedback/Skeleton';
import EmptyState from '../../../shared/components/feedback/EmptyState';
import { IconChart } from '../../../shared/components/icons/index';
import { savingsRate } from '../utils/insights';

/** Dica do mes: entrou, saiu, investiu (ou resgatou) e quanto da renda ficou guardado. */
function MonthTooltip({ active, payload }) {
  const m = active && payload?.[0]?.payload;
  if (!m) return null;
  const rows = [
    ['Entrou', fmt(m.income), CHART_COLORS.teal],
    ['Saiu', fmt(m.expenseShown), CHART_COLORS.brick],
    (m.invested_raw ?? 0) < 0 ? ['Resgatou', fmt(-m.invested_raw), CHART_COLORS.gold] : ['Investiu', fmt(m.invested), CHART_COLORS.gold],
  ];
  return (
    <div className="chart-tooltip">
      <div className="chart-tooltip-label">{`${monthLabel(m.month)} ${m.year}`}</div>
      {rows.map(([name, value, color]) => (
        <div className="chart-tooltip-row" key={name}>
          <span className="chart-tooltip-dot" style={{ background: color }} />
          <span className="chart-tooltip-name">{name}</span>
          <span className="chart-tooltip-val num">{value}</span>
        </div>
      ))}
      {m.rate != null && (
        <div className="chart-tooltip-row">
          <span className="chart-tooltip-name">Guardou</span>
          <span className="chart-tooltip-val num">{Math.round(m.rate)}%</span>
        </div>
      )}
    </div>
  );
}

/** Embaixo de cada coluna: o mes e a % guardada (verde a partir de 20%). */
function MonthTick({ x, y, payload, months }) {
  const m = months.find((row) => row.key === payload.value);
  if (!m) return null;
  const color = m.rate == null || m.open ? 'var(--ink-faint)' : m.rate >= 20 ? 'var(--teal)' : 'var(--brick)';
  return (
    <g transform={`translate(${x},${y})`}>
      <text y={12} textAnchor="middle" className="num" fontSize={10.5} style={{ fill: 'var(--ink-soft)' }}>
        {monthLabel(m.month).toLowerCase()}
      </text>
      <text y={26} textAnchor="middle" className="num" fontSize={10} fontWeight={600} style={{ fill: color }}>
        {m.rate == null ? '—' : `${Math.round(m.rate)}%`}
      </text>
    </g>
  );
}

// Uma cor por serie; so' aparece (barra e legenda) a que tem valor em algum mes mostrado.
const SERIES = [
  { key: 'income', label: 'Entrou', color: CHART_COLORS.teal, swatch: 'dash-key-in' },
  { key: 'expenseShown', label: 'Saiu', color: CHART_COLORS.brick, swatch: 'dash-key-out' },
  { key: 'invested', label: 'Investiu', color: CHART_COLORS.gold, swatch: 'dash-key-inv' },
];

export default function LeftoverHistoryCard({ history, loading, onOpenMonth }) {
  // Celular: so os 6 ultimos meses (no ano, com `onOpenMonth`, todos), para caber na largura com o mes atual a vista.
  const mobile = useMediaQuery('(max-width: 720px)');
  const now = new Date();
  // Tudo real: no mes atual, o que entrou e saiu ate hoje (sem previsao).
  const months = history.map((m) => ({
    ...m,
    expenseShown: m.expense,
    // invested e' o aporte liquido: negativo quando resgatou mais do que aportou (barra zerada).
    invested: Math.max(m.invested || 0, 0),
    invested_raw: m.invested,
    rate: savingsRate(m.income, m.expense),
    open: m.year === now.getFullYear() && m.month === now.getMonth() + 1,
    key: `${m.year}-${m.month}`,
  }));
  const shown = mobile && !onOpenMonth ? months.slice(-6) : months;
  const series = SERIES.filter((s) => shown.some((m) => m[s.key] > 0));
  const withIncome = months.filter((m) => m.income > 0);
  // O mes atual ainda nao fechou (o % dele muda ate o fim): so' meses fechados entram na conta.
  const closedWithIncome = withIncome.filter((m) => !m.open);
  const totalIncome = closedWithIncome.reduce((s, m) => s + m.income, 0);
  const totalExpense = closedWithIncome.reduce((s, m) => s + m.expenseShown, 0);
  const overall = savingsRate(totalIncome, totalExpense);
  const closedCount = months.filter((m) => !m.open).length;
  const best = [...closedWithIncome].sort((a, b) => b.rate - a.rate)[0];

  return (
    <section className="card dv-card dash-card">
      <div className="dv-head">
        <h2 className="dv-title">Quanto sobra por mês</h2>
        <span className="dash-head-note">% da renda guardada</span>
      </div>
      <div className="dash-body">
        {loading ? (
          <Skeleton height={250} />
        ) : withIncome.length === 0 ? (
          <div className="empty-card">
            <EmptyState icon={IconChart} title={onOpenMonth ? 'Nenhuma receita neste ano' : 'Nenhuma receita nos últimos 12 meses'} subtitle="Registre suas receitas para ver quanto sobra." />
          </div>
        ) : (
          <>
            {overall != null && (
              <div className="dash-stat">
                <b className={`num ${overall >= 0 ? 'pos' : 'neg'}`}>{Math.round(overall)}%</b>
                {mobile ? 'em' : 'da renda guardada em'} {closedCount} {closedCount === 1 ? 'mês fechado' : 'meses fechados'}
                {best && !mobile ? ` · melhor mês: ${monthLabel(best.month).toLowerCase()} (${Math.round(best.rate)}%)` : ''}
              </div>
            )}
            <div className="dash-hist">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={shown} margin={{ top: 4, right: 0, bottom: 0, left: 0 }} barGap={2} barCategoryGap="22%"
                  style={onOpenMonth ? { cursor: 'pointer' } : undefined}
                  onClick={onOpenMonth ? (state) => {
                    const month = shown[Number(state?.activeTooltipIndex)]?.month;
                    if (month) onOpenMonth(month);
                  } : undefined}
                >
                  <XAxis dataKey="key" interval={0} tickLine={false} axisLine={{ stroke: CHART_COLORS.line }} height={42} tick={<MonthTick months={shown} />} />
                  <YAxis hide />
                  <Tooltip content={<MonthTooltip />} cursor={{ fill: CHART_COLORS.bg, radius: 4 }} isAnimationActive={false} />
                  {series.map((s, i) => (
                    <Bar key={s.key} dataKey={s.key} fill={s.color} maxBarSize={12} radius={[2, 2, 0, 0]} {...seriesAnimation(i * 120)} />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="dash-legend">
              {series.map((s) => (
                <span key={s.key}>
                  <i className={`dash-key ${s.swatch}`} />
                  {s.label}
                </span>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
