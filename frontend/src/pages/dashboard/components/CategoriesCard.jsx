// Card "Gastos por categoria" do Dashboard: o mês contra o anterior; clicar abre as compras da categoria.
// Usado por:
//   - pages/dashboard/components/MonthView.jsx
//   - pages/dashboard/components/YearView.jsx

import { fmt } from '../../../shared/utils/format';
import Skeleton from '../../../shared/components/feedback/Skeleton';
import EmptyState from '../../../shared/components/feedback/EmptyState';
import { IconGrid } from '../../../shared/components/icons/index';

// `previous` de cada categoria: o mes anterior ou, com `year`, o ano anterior. Ano sem anterior mostra a parte de cada uma no gasto.
function labels(year, hasPrevious) {
  if (!year) return { note: '% do mês anterior', spent: 'este mês', over: 'a mais', previous: 'mês anterior' };
  if (!hasPrevious) return { note: '% do gasto do ano', spent: `gasto em ${year}` };
  return { note: `% do gasto em ${year - 1}`, spent: `em ${year}`, over: `acima de ${year - 1}`, previous: `em ${year - 1}` };
}

export default function CategoriesCard({ categories, loading, onOpen, year, hasPrevious = true }) {
  const text = labels(year, hasPrevious);
  const spentTotal = categories.reduce((sum, c) => sum + c.total, 0);
  // A legenda so' explica o que esta desenhado nas barras.
  const hasBefore = categories.some((c) => c.previous > 0);
  const hasOver = categories.some((c) => c.previous > 0 && c.total > c.previous);
  const max = Math.max(1, ...categories.map((c) => Math.max(c.total, c.previous)));

  return (
    <section className="card dv-card dash-card">
      <div className="dv-head">
        <h2 className="dv-title">Gastos por categoria</h2>
        <span className="dash-head-note">{text.note}</span>
      </div>
      {loading ? (
        <div className="dash-body">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} height={16} style={{ margin: '10px 0' }} />
          ))}
        </div>
      ) : categories.length === 0 ? (
        <div className="empty-card">
          <EmptyState icon={IconGrid} title={`Nenhum gasto neste ${year ? 'ano' : 'mês'}`} subtitle={`Troque o ${year ? 'ano' : 'mês'} ou registre uma despesa pelo botão +.`} />
        </div>
      ) : (
        <>
          <div className="dash-cats">
            {categories.map((c) => {
              const base = hasPrevious ? c.previous : spentTotal;
              const pct = base > 0 ? Math.round((c.total / base) * 100) : null;
              const tone = pct == null || !hasPrevious ? '' : pct > 100 ? 'neg' : pct <= 70 ? 'pos' : '';
              return (
                <button
                  type="button"
                  key={c.id}
                  className="dash-cat"
                  onClick={() => onOpen(c)}
                >
                  <span className="dash-cat-name">{c.name}</span>
                  <span className="dash-cat-track" aria-hidden="true" style={{ '--cat': c.color_hex || 'var(--ink-faint)' }}>
                    {/* claro: o periodo anterior; cheio: o gasto ate ele; listrado: o que passou */}
                    {c.previous > 0 && <span className="dash-cat-before" style={{ width: `${(c.previous / max) * 100}%` }} />}
                    <span className="dash-cat-fill" style={{ width: `${(Math.min(c.total, c.previous || c.total) / max) * 100}%` }} />
                    {c.previous > 0 && c.total > c.previous && (
                      <span
                        className="dash-cat-over"
                        style={{ left: `${(c.previous / max) * 100}%`, width: `${((c.total - c.previous) / max) * 100}%` }}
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
                {text.spent}
              </span>
              {text.over && hasOver && (
                <span>
                  <i className="dash-key dash-key-over" />
                  {text.over}
                </span>
              )}
              {text.previous && hasBefore && (
                <span>
                  <i className="dash-key dash-key-before" />
                  {text.previous}
                </span>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
