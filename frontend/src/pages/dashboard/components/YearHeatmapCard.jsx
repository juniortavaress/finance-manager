// Card "Gastos por mês" da visão anual: os 12 meses, mais fortes onde saiu mais; clicar abre o mês.
// Usado por: pages/dashboard/components/YearView.jsx

import { fmt, monthLabel, monthLabelFull } from '../../../shared/utils/format';
import { valuesHidden } from '../../../shared/utils/privacy';
import Skeleton from '../../../shared/components/feedback/Skeleton';
import HeatScale from './HeatScale';

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

export default function YearHeatmapCard({ months, loading, onOpenMonth }) {
  const spent = months.map((m) => m.expense).filter((v) => v > 0);
  const max = Math.max(1, ...spent);
  // Os meses gastam parecido: a cor mede a partir do menor deles, senao todos ficam iguais.
  const floor = spent.length > 1 ? Math.min(...spent) * 0.9 : 0;

  return (
    <section className="card dv-card dash-card">
      <div className="dv-head">
        <h2 className="dv-title">Gastos por mês</h2>
        <span className="dash-head-note">clique para abrir o mês</span>
      </div>
      <div className="dash-body">
        {loading ? (
          <Skeleton height={250} />
        ) : (
          <>
            <div className="dash-cal dash-cal-year">
              {MONTHS.map((month) => {
                const row = months.find((m) => m.month === month);
                const label = monthLabel(month).toLowerCase();
                if (!row) {
                  return (
                    <span key={month} className="dash-cal-day dash-cal-future">
                      <b>{label}</b>
                    </span>
                  );
                }
                const strength = row.expense > 0 ? 0.12 + 0.88 * ((row.expense - floor) / (max - floor)) : 0;
                return (
                  <button
                    type="button"
                    key={month}
                    className={`dash-cal-day${strength > 0.55 ? ' dash-cal-strong' : ''}`}
                    style={{ '--heat': `${Math.round(strength * 100)}%` }}
                    aria-label={`Abrir ${monthLabelFull(month)}`}
                    title={fmt(row.expense)}
                    onClick={() => onOpenMonth(month)}
                  >
                    <b>{label}</b>
                    <span className="num">{row.expense > 0 ? (valuesHidden() ? '••' : Math.round(row.expense).toLocaleString('pt-BR')) : ''}</span>
                  </button>
                );
              })}
            </div>
            <HeatScale />
          </>
        )}
      </div>
    </section>
  );
}
