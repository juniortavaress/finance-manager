// Card "Ritmo do mês" do Dashboard: gasto acumulado do mês contra o mês passado; passar o mouse mostra os valores do dia.
// Usado por: pages/dashboard/Dashboard.jsx

import { useState } from 'react';
import { fmt } from '../../../shared/utils/format';
import Skeleton from '../../../shared/components/feedback/Skeleton';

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
  const [hoverDay, setHoverDay] = useState(null);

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
  const days = period.days_in_month;
  const actual = cumulative.current;
  const previous = cumulative.previous;
  const top = Math.max(...actual, ...previous, 1) * 1.08;
  const yPct = (v) => `${(1 - v / top) * 100}%`;

  // O mes passado e' esticado na largura do grafico: no dia X deste mes, a linha
  // dele esta' no dia proporcional (meses com tamanhos diferentes).
  const prevIndex = (day) => Math.min(previous.length, Math.max(1, Math.round((day / days) * previous.length)));
  function onMove(e) {
    const box = e.currentTarget.getBoundingClientRect();
    const frac = (e.clientX - box.left) / box.width;
    setHoverDay(Math.min(days, Math.max(1, Math.round(frac * days))));
  }
  const hover =
    hoverDay == null
      ? null
      : {
          day: hoverDay,
          left: `${(hoverDay / days) * 100}%`,
          current: hoverDay <= actual.length ? actual[hoverDay - 1] : null,
          previous: previous.length ? previous[prevIndex(hoverDay) - 1] : null,
          previousDay: previous.length ? prevIndex(hoverDay) : null,
        };

  return (
    <section className="card dv-card dash-card">
      <div className="dv-head">
        <h2 className="dv-title">Ritmo do mês</h2>
        <span className="dash-head-note">gasto acumulado</span>
      </div>
      <div className="dash-body dash-pace-body">
        {change != null && (
          <div className="dash-stat">
            <b className={`num ${change > 0 ? 'neg' : 'pos'}`}>{`${change >= 0 ? '+' : '−'}${Math.round(Math.abs(change))}%`}</b>
            que o mês passado no mesmo dia
          </div>
        )}
        <div className="dash-pace-chart" onMouseMove={onMove} onMouseLeave={() => setHoverDay(null)}>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
            <path d={`M0 ${H} H${W}`} className="dash-pace-axis" />
            {/* mes passado esticado na largura do grafico (meses com tamanhos diferentes) */}
            <path d={pathOf([0, ...previous], 0, Math.max(previous.length, 1), top)} className="dash-pace-prev" />
            <path d={pathOf([0, ...actual], 0, days, top)} className="dash-pace-actual" />
          </svg>
          {hover && (
            <>
              <span className="dash-pace-cursor" style={{ left: hover.left }} aria-hidden="true" />
              {hover.previous != null && (
                <span className="dash-pace-dot dash-pace-dot-prev" style={{ left: hover.left, top: yPct(hover.previous) }} aria-hidden="true" />
              )}
              {hover.current != null && (
                <span className="dash-pace-dot dash-pace-dot-actual" style={{ left: hover.left, top: yPct(hover.current) }} aria-hidden="true" />
              )}
              <div className={`dash-pace-tip${hover.day > days / 2 ? ' dash-pace-tip-left' : ''}`} style={{ left: hover.left }}>
                <b>Dia {hover.day}</b>
                <span>
                  Este mês <b className="num">{hover.current != null ? fmt(hover.current) : 'ainda não chegou'}</b>
                </span>
                {hover.previous != null && (
                  <span>
                    Mês passado{hover.previousDay !== hover.day ? ` (dia ${hover.previousDay})` : ''} <b className="num">{fmt(hover.previous)}</b>
                  </span>
                )}
              </div>
            </>
          )}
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
          <span>
            <i className="dash-key dash-key-line dash-key-prev" />
            mês passado
          </span>
        </div>
      </div>
    </section>
  );
}
