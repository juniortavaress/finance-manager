// Card "Ritmo do ano": gasto acumulado mês a mês contra o ano passado.
// Usado por: pages/dashboard/components/YearView.jsx

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fmt, monthLabel, monthLabelFull } from '../../../shared/utils/format';
import Skeleton from '../../../shared/components/feedback/Skeleton';
import { CHART_COLORS } from '../../../shared/components/charts/theme';
import { seriesAnimation } from '../../../shared/components/charts/animation';
import { pctText, yearTotals } from '../utils/insights';

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

function accumulated(months) {
  let total = 0;
  return Object.fromEntries(months.map((m) => [m.month, (total += m.expense)]));
}

function PaceTooltip({ active, payload, year }) {
  const row = active && payload?.[0]?.payload;
  if (!row || row.month === 0) return null;
  const rows = [
    [year, row.current, CHART_COLORS.brick],
    [year - 1, row.previous, CHART_COLORS.inkFaint],
  ].filter(([, value]) => value != null);
  return (
    <div className="chart-tooltip">
      <div className="chart-tooltip-label">Até {monthLabelFull(row.month).toLowerCase()}</div>
      {rows.map(([name, value, color]) => (
        <div className="chart-tooltip-row" key={name}>
          <span className="chart-tooltip-dot" style={{ background: color }} />
          <span className="chart-tooltip-name">{name}</span>
          <span className="chart-tooltip-val num">{fmt(value)}</span>
        </div>
      ))}
    </div>
  );
}

export default function YearPaceCard({ insights, loading }) {
  const ready = !loading && insights;
  const months = insights?.months || [];
  const previousMonths = insights?.previous_months || [];
  const hasPrevious = previousMonths.length > 0;
  const current = accumulated(months);
  const previous = accumulated(previousMonths);
  const data = [{ month: 0, current: 0, previous: hasPrevious ? 0 : null }].concat(
    MONTHS.map((month) => ({ month, current: current[month] ?? null, previous: previous[month] ?? null }))
  );
  const before = insights?.previous?.expense || 0;
  const change = before > 0 ? ((yearTotals(months).expense - before) / before) * 100 : null;

  return (
    <section className="card dv-card dash-card">
      <div className="dv-head">
        <h2 className="dv-title">Ritmo do ano</h2>
        <span className="dash-head-note">gasto acumulado</span>
      </div>
      <div className="dash-body">
        {!ready ? (
          <Skeleton height={240} />
        ) : (
          <>
            {change != null && (
              <div className="dash-stat">
                <b className={`num ${change > 0 ? 'neg' : 'pos'}`}>{pctText(change)}</b>
                que {insights.year - 1}
                {insights.is_current ? ' no mesmo período' : ''}
              </div>
            )}
            <div className="dash-pace-chart">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data} margin={{ top: 6, right: 2, bottom: 0, left: 2 }}>
                  <CartesianGrid vertical={false} stroke={CHART_COLORS.line} strokeDasharray="3 4" />
                  <XAxis dataKey="month" type="number" domain={[0, 12]} hide />
                  <YAxis hide domain={[0, (max) => max * 1.08]} />
                  <Tooltip content={<PaceTooltip year={insights.year} />} cursor={{ stroke: CHART_COLORS.inkFaint, strokeDasharray: '3 3' }} />
                  <Line type="monotone" dataKey="previous" stroke={CHART_COLORS.inkFaint} strokeWidth={1.6} strokeOpacity={0.75} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }} {...seriesAnimation(0)} />
                  <Line type="monotone" dataKey="current" stroke={CHART_COLORS.brick} strokeWidth={2.8} dot={false} activeDot={{ r: 5, strokeWidth: 2, stroke: '#fff' }} {...seriesAnimation(250)} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            {/* cada rotulo fica no fim do seu mes, onde o acumulado dele fecha */}
            <div className="dash-pace-days dash-pace-months num">
              {MONTHS.map((m) => (
                <span key={m}>{monthLabel(m).toLowerCase()}</span>
              ))}
            </div>
            <div className="dash-legend">
              <span>
                <i className="dash-key dash-key-line dash-key-actual" />
                {insights.year}
              </span>
              {hasPrevious && (
                <span>
                  <i className="dash-key dash-key-line dash-key-prev" />
                  {insights.year - 1}
                </span>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
