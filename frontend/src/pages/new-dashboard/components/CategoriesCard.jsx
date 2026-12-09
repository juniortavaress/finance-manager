// Card "Gastos por categoria" do Novo dashboard: o mês contra a média dos 3 anteriores; clicar abre as compras da categoria.
// Usado por: pages/new-dashboard/NewDashboard.jsx

import { fmt } from '../../../shared/utils/format';
import Skeleton from '../../../shared/components/feedback/Skeleton';
import EmptyState from '../../../shared/components/feedback/EmptyState';
import { IconGrid } from '../../../shared/components/icons/index';
import { categoriesOverAverage, joinNames } from '../utils/insights';

export default function CategoriesCard({ categories, loading, isCurrent, onOpen }) {
  const max = Math.max(1, ...categories.map((c) => Math.max(c.total, c.average)));
  const over = categoriesOverAverage(categories);

  return (
    <section className="card dv-card nd-card">
      <div className="dv-head">
        <h2 className="dv-title">Gastos por categoria</h2>
        <span className="nd-head-note">% da média mensal</span>
      </div>
      {loading ? (
        <div className="nd-body">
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
          <div className="nd-cats">
            {categories.map((c) => {
              const pct = c.average > 0 ? Math.round((c.total / c.average) * 100) : null;
              const tone = pct == null ? '' : pct > 100 ? 'neg' : pct <= 70 ? 'pos' : '';
              return (
                <button
                  type="button"
                  key={c.id}
                  className="nd-cat"
                  onClick={() => onOpen(c)}
                  title={`${c.name}: ${fmt(c.total)}${c.average > 0 ? ` · média mensal ${fmt(c.average)}` : ''}. Clique para ver as compras`}
                >
                  <span className="nd-cat-name">{c.name}</span>
                  <span className="nd-cat-track" aria-hidden="true" style={{ '--cat': c.color_hex || 'var(--ink-faint)' }}>
                    {/* claro: a media; cheio: o gasto ate a media; listrado: o que passou dela */}
                    {c.average > 0 && <span className="nd-cat-avg" style={{ width: `${(c.average / max) * 100}%` }} />}
                    <span className="nd-cat-fill" style={{ width: `${(Math.min(c.total, c.average || c.total) / max) * 100}%` }} />
                    {c.average > 0 && c.total > c.average && (
                      <span
                        className="nd-cat-over"
                        style={{ left: `${(c.average / max) * 100}%`, width: `${((c.total - c.average) / max) * 100}%` }}
                      />
                    )}
                  </span>
                  <span className="nd-cat-value num">{fmt(c.total)}</span>
                  <span className={`nd-cat-pct num ${tone}`}>{pct == null ? 'nova' : `${pct}%`}</span>
                </button>
              );
            })}
          </div>
          <div className="nd-foot">
            <div className="nd-legend">
              <span>
                <i className="nd-key nd-key-fill" />
                gasto no mês
              </span>
              <span>
                <i className="nd-key nd-key-over" />
                acima da média
              </span>
              <span>
                <i className="nd-key nd-key-avg" />
                média mensal dos últimos 3 meses (claro)
              </span>
            </div>
            {over.length > 0 && (
              <p className="nd-note">
                <b className="neg">{joinNames(over)}</b> {over.length === 1 ? 'já passou' : 'já passaram'} da média do mês inteiro
                {isCurrent ? ' e o mês ainda não acabou' : ''}.
              </p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
