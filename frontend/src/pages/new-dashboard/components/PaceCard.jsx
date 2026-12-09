// Card "Ritmo do mês" do Novo dashboard: gasto acumulado do mês contra o mês passado.
// Usado por: pages/new-dashboard/NewDashboard.jsx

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

  const { period, spent_change_pct: change, cumulative } = insights;
  const days = period.days_in_month;
  const actual = cumulative.current;
  const previous = cumulative.previous;
  const top = Math.max(...actual, ...previous, 1) * 1.08;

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
            {/* mes passado esticado na largura do grafico (meses com tamanhos diferentes) */}
            <path d={pathOf([0, ...previous], 0, Math.max(previous.length, 1), top)} className="nd-pace-prev" />
            <path d={pathOf([0, ...actual], 0, days, top)} className="nd-pace-actual" />
          </svg>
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
        </div>
      </div>
    </section>
  );
}
