// Card "Gastos por dia" do Novo dashboard: calendário de 5 semanas (segunda a domingo) com o dia a dia; clicar abre as compras do dia.
// Usado por: pages/new-dashboard/NewDashboard.jsx

import { valuesHidden } from '../../../shared/utils/privacy';
import { fmt } from '../../../shared/utils/format';
import { localIsoDate } from '../../../shared/utils/date';
import Skeleton from '../../../shared/components/feedback/Skeleton';
import { weekendShare } from '../utils/insights';

const WEEKDAYS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export default function DailyHeatmapCard({ heatmap, loading, onOpenDay }) {
  const today = localIsoDate();
  const max = Math.max(1, ...heatmap.map((d) => d.amount || 0));
  const share = weekendShare(heatmap);
  const hidden = valuesHidden();

  return (
    <section className="card dv-card nd-card">
      <div className="dv-head">
        <h2 className="dv-title">Gastos por dia</h2>
        <span className="nd-head-note">últimas 5 semanas</span>
      </div>
      <div className="nd-body">
        {loading ? (
          <Skeleton height={250} />
        ) : (
          <>
            <div className="nd-cal nd-cal-head">
              {WEEKDAYS.map((w) => (
                <span key={w}>{w}</span>
              ))}
            </div>
            <div className="nd-cal">
              {heatmap.map((d, i) => {
                const date = new Date(`${d.date}T00:00:00`);
                const day = date.getDate();
                const showMonth = i === 0 || day === 1;
                const label = `${day}${showMonth ? ` ${MONTHS[date.getMonth()]}` : ''}`;
                if (d.amount == null) {
                  return (
                    <span key={d.date} className="nd-cal-day nd-cal-future" title={`${day}/${date.getMonth() + 1}: ainda não chegou`}>
                      <b>{label}</b>
                    </span>
                  );
                }
                const strength = d.amount > 0 ? 0.12 + 0.88 * (d.amount / max) : 0;
                return (
                  <button
                    type="button"
                    key={d.date}
                    className={`nd-cal-day${d.date === today ? ' nd-cal-today' : ''}${strength > 0.55 ? ' nd-cal-strong' : ''}`}
                    style={{ '--heat': `${Math.round(strength * 100)}%` }}
                    title={`${day}/${date.getMonth() + 1}: ${fmt(d.amount)} no dia a dia. Clique para ver as compras`}
                    onClick={() => onOpenDay(d.date)}
                  >
                    <b>{label}</b>
                    <span className="num">{d.amount > 0 ? (hidden ? '••' : Math.round(d.amount).toLocaleString('pt-BR')) : ''}</span>
                  </button>
                );
              })}
            </div>
            <div className="nd-cal-scale">
              menos
              <span aria-hidden="true">
                {[15, 35, 55, 75, 95].map((v) => (
                  <i key={v} style={{ '--heat': `${v}%` }} />
                ))}
              </span>
              mais
              <span className="nd-cal-scale-note">valores em R$, sem recorrentes e parcelas</span>
            </div>
            <p className="nd-note">
              Clique num dia para ver as compras.
              {share != null && (
                <>
                  {' '}
                  Sábados e domingos levam <b className="neg">{Math.round(share)}%</b> do que você gasta no dia a dia, em 2 de cada 7 dias.
                </>
              )}
            </p>
          </>
        )}
      </div>
    </section>
  );
}
