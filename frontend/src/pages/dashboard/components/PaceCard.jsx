// Card "Ritmo do mês" do Dashboard: gasto acumulado do mês contra o mês passado; passar o mouse mostra os valores do dia.
// Usado por: pages/dashboard/components/MonthView.jsx

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fmt } from '../../../shared/utils/format';
import Skeleton from '../../../shared/components/feedback/Skeleton';
import { CHART_COLORS } from '../../../shared/components/charts/theme';
import { seriesAnimation } from '../../../shared/components/charts/animation';

/** Dica do dia: quanto ja tinha saido este mes e no mes passado (no dia proporcional). */
function PaceTooltip({ active, payload }) {
  const row = active && payload?.[0]?.payload;
  if (!row || row.day === 0) return null;
  return (
    <div className="chart-tooltip">
      <div className="chart-tooltip-label">Dia {row.day}</div>
      <div className="chart-tooltip-row">
        <span className="chart-tooltip-dot" style={{ background: CHART_COLORS.brick }} />
        <span className="chart-tooltip-name">Este mês</span>
        <span className="chart-tooltip-val num">{row.current != null ? fmt(row.current) : 'ainda não chegou'}</span>
      </div>
      {row.previous != null && (
        <div className="chart-tooltip-row">
          <span className="chart-tooltip-dot" style={{ background: CHART_COLORS.inkFaint }} />
          <span className="chart-tooltip-name">Mês passado{row.previousDay !== row.day ? ` (dia ${row.previousDay})` : ''}</span>
          <span className="chart-tooltip-val num">{fmt(row.previous)}</span>
        </div>
      )}
    </div>
  );
}

export default function PaceCard({ insights, loading }) {
  if (loading || !insights) {
    return (
      <section className="card dv-card dash-card">
        <div className="dv-head">
          <h2 className="dv-title">Ritmo do mês</h2>
        </div>
        <div className="dash-body">
          <Skeleton height={240} />
        </div>
      </section>
    );
  }

  const { period, spent_change_pct: change, cumulative } = insights;
  const changePct = Math.round(change || 0);
  const days = period.days_in_month;
  const actual = cumulative.current;
  const previous = cumulative.previous;
  // O mes passado e' esticado na largura do grafico: no dia X deste mes, a linha
  // dele esta' no dia proporcional (meses com tamanhos diferentes).
  const prevIndex = (day) => Math.min(previous.length, Math.max(1, Math.round((day / days) * previous.length)));
  const data = Array.from({ length: days + 1 }, (_, day) => ({
    day,
    current: day === 0 ? 0 : day <= actual.length ? actual[day - 1] : null,
    previous: day === 0 ? 0 : previous.length ? previous[prevIndex(day) - 1] : null,
    previousDay: previous.length ? prevIndex(day) : null,
  }));

  return (
    <section className="card dv-card dash-card">
      <div className="dv-head">
        <h2 className="dv-title">Ritmo do mês</h2>
        <span className="dash-head-note">gasto acumulado</span>
      </div>
      <div className="dash-body">
        {change != null && (
          <div className="dash-stat">
            <b className={`num ${changePct > 0 ? 'neg' : 'pos'}`}>{`${changePct > 0 ? '+' : changePct < 0 ? '−' : ''}${Math.abs(changePct)}%`}</b>
            que o mês passado no mesmo dia
          </div>
        )}
        <div className="dash-pace-chart">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 6, right: 2, bottom: 0, left: 2 }}>
              <CartesianGrid vertical={false} stroke={CHART_COLORS.line} strokeDasharray="3 4" />
              <XAxis dataKey="day" type="number" domain={[0, days]} hide />
              <YAxis hide domain={[0, (max) => max * 1.08]} />
              <Tooltip content={<PaceTooltip />} cursor={{ stroke: CHART_COLORS.inkFaint, strokeDasharray: '3 3' }} />
              <Line type="monotone" dataKey="previous" stroke={CHART_COLORS.inkFaint} strokeWidth={1.6} strokeOpacity={0.75} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }} {...seriesAnimation(0)} />
              <Line type="monotone" dataKey="current" stroke={CHART_COLORS.brick} strokeWidth={2.8} dot={false} activeDot={{ r: 5, strokeWidth: 2, stroke: '#fff' }} connectNulls={false} {...seriesAnimation(250)} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div className="dash-pace-days num">
          <span>dia 1</span>
          {period.is_current && <span>hoje, dia {period.elapsed_days}</span>}
          <span>dia {days}</span>
        </div>
        <div className="dash-legend">
          <span>
            <i className="dash-key dash-key-line dash-key-actual" />
            este mês
          </span>
          {previous.some((v) => v > 0) && (
            <span>
              <i className="dash-key dash-key-line dash-key-prev" />
              mês passado
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
