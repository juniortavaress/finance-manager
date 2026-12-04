// Gráfico de receitas x despesas por mês ou ano no dashboard.
// Usado por: pages/dashboard/Dashboard.jsx

import { useState } from 'react';
import { BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { fmt, monthLabel } from '../../../shared/utils/format';
import ChartScrollContainer from '../../../shared/components/charts/ChartScrollContainer';
import ChartTooltip from '../../../shared/components/charts/ChartTooltip';
import { CHART_COLORS } from '../../../shared/components/charts/theme';

const COL_WIDTH = 56;
const MIN_WIDTH = 100;

export default function IncomeExpenseChart({ periods, granularity, selectedPeriod, onSelectPeriod }) {
  const [highlightedYear, setHighlightedYear] = useState(null);

  const data = periods.map((p) => ({
    key: granularity === 'yearly' ? String(p.year) : `${p.year}-${p.month}`,
    label: granularity === 'yearly' ? String(p.year) : monthLabel(p.month),
    fullLabel: granularity === 'yearly' ? String(p.year) : `${monthLabel(p.month)} ${p.year}`,
    income: p.income,
    expense: p.expense,
    investment: p.investment ?? 0,
    year: p.year,
    month: p.month,
  }));

  const labelByKey = Object.fromEntries(data.map((d) => [d.key, d.label]));
  const fullLabelByKey = Object.fromEntries(data.map((d) => [d.key, d.fullLabel]));

  const isSelected = (p) =>
    granularity === 'monthly' && selectedPeriod && p.year === selectedPeriod.year && p.month === selectedPeriod.month;
  const hasSelection = granularity === 'monthly' && data.some(isSelected);

  const width = Math.max(data.length * COL_WIDTH, MIN_WIDTH);

  function handleClick(state) {
    const index = state?.activeTooltipIndex;
    if (index == null || index < 0) return;
    const payload = data[index];
    if (!payload) return;
    if (granularity === 'monthly') {
      onSelectPeriod?.({ year: payload.year, month: payload.month });
    } else {
      setHighlightedYear((prev) => (prev === payload.year ? null : payload.year));
    }
  }

  const highlighted = granularity === 'yearly' ? data.find((d) => d.year === highlightedYear) : null;

  return (
    <div>
      <ChartScrollContainer width={width} height={180}>
        <ResponsiveContainer width="100%" height={180}>
          <BarChart data={data} onClick={handleClick} style={{ cursor: 'pointer' }}>
            <CartesianGrid vertical={false} stroke={CHART_COLORS.line} />
            <XAxis
              dataKey="key"
              tickFormatter={(key) => labelByKey[key] ?? key}
              tick={{ fontFamily: 'IBM Plex Mono', fontSize: 10.5, fill: CHART_COLORS.inkFaint }}
              axisLine={{ stroke: CHART_COLORS.line }}
              tickLine={false}
            />
            <YAxis hide />
            <Tooltip
              content={<ChartTooltip formatter={fmt} labelFormatter={(key) => fullLabelByKey[key] ?? key} />}
              cursor={{ fill: CHART_COLORS.bg }}
            />
            <Bar dataKey="income" name="Receita" fill={CHART_COLORS.teal} radius={[2, 2, 0, 0]} barSize={9}>
              {data.map((d) => (
                <Cell key={d.key} opacity={!hasSelection || isSelected(d) ? 1 : 0.25} style={{ transition: 'opacity 0.2s ease' }} />
              ))}
            </Bar>
            <Bar dataKey="expense" name="Despesa" fill={CHART_COLORS.brick} radius={[2, 2, 0, 0]} barSize={9}>
              {data.map((d) => (
                <Cell key={d.key} opacity={!hasSelection || isSelected(d) ? 1 : 0.25} style={{ transition: 'opacity 0.2s ease' }} />
              ))}
            </Bar>
            <Bar dataKey="investment" name="Investimento" fill={CHART_COLORS.gold} radius={[2, 2, 0, 0]} barSize={9}>
              {data.map((d) => (
                <Cell key={d.key} opacity={!hasSelection || isSelected(d) ? 1 : 0.25} style={{ transition: 'opacity 0.2s ease' }} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </ChartScrollContainer>
      {highlighted && (
        <div className="chart-year-summary">
          <span>{highlighted.label}</span>
          <span>
            Receita <strong className="num">{fmt(highlighted.income)}</strong>
          </span>
          <span>
            Despesa <strong className="num">{fmt(highlighted.expense)}</strong>
          </span>
          <span>
            Investimento <strong className="num">{fmt(highlighted.investment)}</strong>
          </span>
        </div>
      )}
    </div>
  );
}
