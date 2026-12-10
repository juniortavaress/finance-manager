// Card "Gastos por categoria" do Dashboard: o mês contra a média dos 3 anteriores; clicar abre as compras da categoria.
// Usado por: pages/dashboard/Dashboard.jsx

import { fmt } from '../../../shared/utils/format';
import Skeleton from '../../../shared/components/feedback/Skeleton';
import EmptyState from '../../../shared/components/feedback/EmptyState';
import { IconGrid } from '../../../shared/components/icons/index';

export default function CategoriesCard({ categories, loading, onOpen }) {
  const max = Math.max(1, ...categories.map((c) => Math.max(c.total, c.average)));

  return (
    <section className="card dv-card dash-card">
      <div className="dv-head">
        <h2 className="dv-title">Gastos por categoria</h2>
        <span className="dash-head-note">% da média mensal</span>
      </div>
      {loading ? (
        <div className="dash-body">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} height={16} style={{ margin: '10px 0' }} />
          ))}
        </div>
      ) : categories.length === 0 ? (
        <div className="empty-card">
          <EmptyState icon={IconGrid} title="Nenhum gasto neste mês" subtitle="Troque o mês ou registre uma despesa pelo botão +." />
        </div>
      ) : (
        <>
          <div className="dash-cats">
            {categories.map((c) => {
              const pct = c.average > 0 ? Math.round((c.total / c.average) * 100) : null;
              const tone = pct == null ? '' : pct > 100 ? 'neg' : pct <= 70 ? 'pos' : '';
              return (
                <button
                  type="button"
                  key={c.id}
                  className="dash-cat"
                  onClick={() => onOpen(c)}
                >
                  <span className="dash-cat-name">{c.name}</span>
                  <span className="dash-cat-track" aria-hidden="true" style={{ '--cat': c.color_hex || 'var(--ink-faint)' }}>
                    {/* claro: a media; cheio: o gasto ate a media; listrado: o que passou dela */}
                    {c.average > 0 && <span className="dash-cat-avg" style={{ width: `${(c.average / max) * 100}%` }} />}
                    <span className="dash-cat-fill" style={{ width: `${(Math.min(c.total, c.average || c.total) / max) * 100}%` }} />
                    {c.average > 0 && c.total > c.average && (
                      <span
                        className="dash-cat-over"
                        style={{ left: `${(c.average / max) * 100}%`, width: `${((c.total - c.average) / max) * 100}%` }}
                      />
                    )}
                  </span>
                  <span className="dash-cat-value num">{fmt(c.total)}</span>
                  <span className={`dash-cat-pct num ${tone}`}>{pct == null ? 'nova' : `${pct}%`}</span>
                </button>
              );
            })}
          </div>
          <div className="dash-foot">
            <div className="dash-legend">
              <span>
                <i className="dash-key dash-key-fill" />
                gasto no mês
              </span>
              <span>
                <i className="dash-key dash-key-over" />
                acima da média
              </span>
              <span>
                <i className="dash-key dash-key-avg" />
                média mensal (3 meses)
              </span>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
