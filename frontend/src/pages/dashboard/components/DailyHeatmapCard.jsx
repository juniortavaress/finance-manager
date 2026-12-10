// Card "Gastos por dia" do Dashboard: calendário do mês (semanas de segunda a domingo) com tudo o que saiu em cada dia; clicar abre as compras do dia.
// Usado por: pages/dashboard/Dashboard.jsx

import { valuesHidden } from '../../../shared/utils/privacy';
import { localIsoDate } from '../../../shared/utils/date';
import Skeleton from '../../../shared/components/feedback/Skeleton';

const WEEKDAYS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export default function DailyHeatmapCard({ heatmap, loading, onOpenDay }) {
  const today = localIsoDate();
  const max = Math.max(1, ...heatmap.map((d) => d.amount || 0));
  const hidden = valuesHidden();
  const first = heatmap.length ? new Date(`${heatmap[0].date}T00:00:00`) : null;
  // Casas vazias antes do dia 1, para o mês começar na coluna do dia da semana certo.
  const blanks = first ? (first.getDay() + 6) % 7 : 0;

  return (
    <section className="card dv-card dash-card">
      <div className="dv-head">
        <h2 className="dv-title">Gastos por dia</h2>
        <span className="dash-head-note">{first ? MONTHS[first.getMonth()] : ''}</span>
      </div>
      <div className="dash-body">
        {loading ? (
          <Skeleton height={250} />
        ) : (
          <>
            <div className="dash-cal dash-cal-head">
              {WEEKDAYS.map((w) => (
                <span key={w}>{w}</span>
              ))}
            </div>
            <div className="dash-cal">
              {Array.from({ length: blanks }, (_, i) => (
                <span key={`blank-${i}`} className="dash-cal-blank" aria-hidden="true" />
              ))}
              {heatmap.map((d) => {
                const date = new Date(`${d.date}T00:00:00`);
                const day = date.getDate();
                const label = String(day);
                if (d.amount == null) {
                  return (
                    <span key={d.date} className="dash-cal-day dash-cal-future">
                      <b>{label}</b>
                    </span>
                  );
                }
                const strength = d.amount > 0 ? 0.12 + 0.88 * (d.amount / max) : 0;
                return (
                  <button
                    type="button"
                    key={d.date}
                    className={`dash-cal-day${d.date === today ? ' dash-cal-today' : ''}${strength > 0.55 ? ' dash-cal-strong' : ''}`}
                    style={{ '--heat': `${Math.round(strength * 100)}%` }}
                    aria-label={`Compras do dia ${day}`}
                    onClick={() => onOpenDay(d.date)}
                  >
                    <b>{label}</b>
                    <span className="num">{d.amount > 0 ? (hidden ? '••' : Math.round(d.amount).toLocaleString('pt-BR')) : ''}</span>
                  </button>
                );
              })}
            </div>
            <div className="dash-cal-scale">
              menos
              <span aria-hidden="true">
                {[15, 35, 55, 75, 95].map((v) => (
                  <i key={v} style={{ '--heat': `${v}%` }} />
                ))}
              </span>
              mais
              <span className="dash-cal-scale-note">valores em R$</span>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
