// Gráfico do Painel admin: pessoas que acessaram (área) e novos cadastros (barras), por dia ou por mês.
// Usado por: pages/admin/overview/AdminOverview.jsx

import { Area, Bar, CartesianGrid, ComposedChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import ChartTooltip from '../../../../shared/components/charts/ChartTooltip';
import { CHART_COLORS } from '../../../../shared/components/charts/theme';
import EmptyState from '../../../../shared/components/feedback/EmptyState';
import { IconActivity } from '../../../../shared/components/icons/index';
import { monthLabel } from '../../../../shared/utils/format';

function shortLabel(key, granularity) {
  if (granularity === 'month') return `${monthLabel(Number(key.slice(5, 7))).toLowerCase()}/${key.slice(2, 4)}`;
  return `${key.slice(8, 10)}/${key.slice(5, 7)}`;
}

function fullLabel(key, granularity) {
  if (granularity === 'month') {
    return new Date(`${key}-01T00:00:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  }
  return new Date(`${key}T00:00:00`).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short' });
}

export default function AccessChart({ series, granularity }) {
  if (!series.some((p) => p.active || p.signups)) {
    return <EmptyState icon={IconActivity} title="Nenhum acesso no período" subtitle="Troque o período para ver mais." />;
  }
  const tick = { fontFamily: 'IBM Plex Mono', fontSize: 10.5, fill: CHART_COLORS.inkFaint };
  return (
    <ResponsiveContainer width="100%" height={240}>
      <ComposedChart data={series} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <defs>
          <linearGradient id="adm-access-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={CHART_COLORS.teal} stopOpacity={0.22} />
            <stop offset="100%" stopColor={CHART_COLORS.teal} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke={CHART_COLORS.line} />
        <XAxis
          dataKey="key"
          tickFormatter={(key) => shortLabel(key, granularity)}
          tick={tick}
          tickLine={false}
          axisLine={{ stroke: CHART_COLORS.line }}
          minTickGap={18}
        />
        <YAxis width={32} allowDecimals={false} domain={[0, (max) => Math.max(max, 2)]} tick={tick} tickLine={false} axisLine={false} />
        <Tooltip
          content={<ChartTooltip labelFormatter={(key) => fullLabel(key, granularity)} />}
          cursor={{ fill: CHART_COLORS.bg }}
        />
        <Bar dataKey="signups" name="Novos cadastros" fill={CHART_COLORS.gold} radius={[3, 3, 0, 0]} maxBarSize={18} />
        <Area
          type="monotone"
          dataKey="active"
          name="Acessaram"
          stroke={CHART_COLORS.teal}
          strokeWidth={2}
          fill="url(#adm-access-fill)"
          dot={false}
          activeDot={{ r: 4 }}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
