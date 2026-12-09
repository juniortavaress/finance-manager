// Card "Ritmo do mês" do Novo dashboard: gasto acumulado do mês contra o mês passado e onde o mês fecha em cada ritmo.
// Usado por: pages/new-dashboard/NewDashboard.jsx

import { fmt } from '../../../shared/utils/format';
import Skeleton from '../../../shared/components/feedback/Skeleton';
import { projectionCurves } from '../utils/insights';

const W = 400;
const H = 220;

function pathOf(values, firstDay, days, top) {
  if (!values.length) return '';
  return values
    .map((v, i) => {
      const x = ((firstDay + i) / days) * W;
      const y = H - (v / top) * H;
      return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');
}

export default function PaceCard({ insights, loading }) {
  if (loading || !insights) {
    return (
      <section className="card dv-card nd-card">
        <div className="dv-head">
          <h2 className="dv-title">Ritmo do mês</h2>
        </div>
        <div className="nd-body">
          <Skeleton height={240} />
        </div>
      </section>
    );
  }

  const { period, income, spent_change_pct: change, leftover } = insights;
  const days = period.days_in_month;
  const curves = projectionCurves(insights);
  const top =
    Math.max(income, ...curves.actual, ...curves.previous, ...curves.atCurrentPace, ...curves.atPreviousPace, 1) * 1.08;
  const yPct = (v) => `${(1 - v / top) * 100}%`;
  const prevDays = curves.previous.length;
  const lastCurrent = curves.atCurrentPace[curves.atCurrentPace.length - 1];
  const lastPrevious = curves.atPreviousPace[curves.atPreviousPace.length - 1];

  return (
    <section className="card dv-card nd-card">
      <div className="dv-head">
        <h2 className="dv-title">Ritmo do mês</h2>
        <span className="nd-head-note">gasto acumulado</span>
      </div>
      <div className="nd-body">
        {change != null && (
          <div className="nd-stat">
            <b className={`num ${change > 0 ? 'neg' : 'pos'}`}>{`${change >= 0 ? '+' : '−'}${Math.round(Math.abs(change))}%`}</b>
            que o mês passado no mesmo dia
          </div>
        )}
        <div className="nd-pace-chart">
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
            <path d={`M0 ${H} H${W}`} className="nd-pace-axis" />
            {income > 0 && <path d={`M0 ${H - (income / top) * H} H${W}`} className="nd-pace-income" />}
            {/* mes passado esticado na largura do grafico (meses com tamanhos diferentes) */}
            <path d={pathOf([0, ...curves.previous], 0, Math.max(prevDays, 1), top)} className="nd-pace-prev" />
            {period.is_current && (
              <>
                <path d={pathOf(curves.atCurrentPace, period.elapsed_days, days, top)} className="nd-pace-proj nd-pace-proj-now" />
                <path d={pathOf(curves.atPreviousPace, period.elapsed_days, days, top)} className="nd-pace-proj nd-pace-proj-prev" />
              </>
            )}
            <path d={pathOf([0, ...curves.actual], 0, days, top)} className="nd-pace-actual" />
          </svg>
          {income > 0 && (
            <span className="nd-pace-label" style={{ left: 0, top: `calc(${yPct(income)} - 18px)` }}>
              renda do mês {fmt(income)}
            </span>
          )}
          {period.is_current && (
            <>
              <span className="nd-pace-label neg" style={{ right: 0, top: `calc(${yPct(lastCurrent)} - 20px)` }}>
                {curves.crossDay ? `passa da renda no dia ${curves.crossDay}` : `fecha em ${fmt(lastCurrent)}`}
              </span>
              <span className="nd-pace-label pos" style={{ right: 0, top: `calc(${yPct(lastPrevious)} + 6px)` }}>
                {leftover.previous_pace >= 0 ? `sobram ${fmt(leftover.previous_pace)}` : `faltam ${fmt(-leftover.previous_pace)}`}
              </span>
            </>
          )}
        </div>
        <div className="nd-pace-days num">
          <span>dia 1</span>
          {period.is_current && <span>hoje, dia {period.elapsed_days}</span>}
          <span>dia {days}</span>
        </div>
        <div className="nd-legend">
          <span>
            <i className="nd-key nd-key-line nd-key-actual" />
            este mês
          </span>
          <span>
            <i className="nd-key nd-key-line nd-key-prev" />
            mês passado
          </span>
          {period.is_current && (
            <>
              <span>
                <i className="nd-key nd-key-dash nd-key-now" />
                se continuar assim
              </span>
              <span>
                <i className="nd-key nd-key-dash nd-key-back" />
                se voltar ao ritmo do mês passado
              </span>
            </>
          )}
        </div>
        {period.is_current && (
          <p className="nd-note nd-only-mobile">
            <b className="neg">
              {curves.crossDay ? `Se continuar assim, passa da renda no dia ${curves.crossDay}.` : `Se continuar assim, o mês fecha em ${fmt(lastCurrent)}.`}
            </b>{' '}
            No ritmo do mês passado, {leftover.previous_pace >= 0 ? `sobram ${fmt(leftover.previous_pace)}` : `faltam ${fmt(-leftover.previous_pace)}`}.
          </p>
        )}
      </div>
    </section>
  );
}
