// Resumo do Dashboard: um cartão por valor no desktop e uma linha com barra para cada no celular; clicar abre o detalhe.
// Usado por:
//   - pages/dashboard/components/MonthSummary.jsx
//   - pages/dashboard/components/YearSummary.jsx

import { fmt } from '../../../shared/utils/format';
import AnimatedNumber from '../../../shared/components/charts/AnimatedNumber';
import Skeleton from '../../../shared/components/feedback/Skeleton';

/**
 * `rows`: { key, label, value, tone ('in' | 'out' | 'inv' | 'left' | 'rest'), planned?, detail? }.
 * Na barra, cheio = o que ja aconteceu; mais fraco = `planned`, o que ainda esta previsto.
 * As barras medem contra `scale`. `detail` so' cabe no cartao do desktop; no celular ele esta' no modal.
 */
export default function SummaryCard({ title, note, rows, scale, loading, onOpen }) {
  return (
    <section className="card dv-card dash-card dash-sum">
      <div className="dv-head">
        <h2 className="dv-title">{title}</h2>
        <span className="dash-head-note">{loading ? '' : note}</span>
      </div>
      <div className="dash-sum-rows" style={{ '--rows': rows.length }}>
        {rows.map(({ key, label, value, tone, planned = 0, detail }) => {
          const done = Math.min(Math.max(value, 0) / scale, 1) * 100;
          const rest = Math.min((planned / scale) * 100, 100 - done);
          return (
            <button type="button" key={key} className="dash-sum-row" disabled={loading} onClick={() => onOpen(key)}>
              <span className="dash-sum-label">{label}</span>
              <span className={`dash-sum-bar dash-sum-bar-${tone}`} aria-hidden="true">
                {!loading && <span className="dash-sum-bar-done" style={{ width: `${done}%` }} />}
                {!loading && rest > 0 && <span className="dash-sum-bar-planned" style={{ left: `${done}%`, width: `${rest}%` }} />}
              </span>
              {loading ? (
                <Skeleton width={92} height={16} />
              ) : (
                <strong className={`num ${value < 0 ? 'neg' : { in: 'pos', out: 'neg', inv: 'dash-gold' }[tone] || ''}`}>
                  <AnimatedNumber value={value} format={fmt} />
                </strong>
              )}
              <span className="dash-sum-detail">{loading ? ' ' : detail}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
