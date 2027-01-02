// Card "Gastos por categoria" do Dashboard: o mês contra a média dos 3 anteriores; clicar abre as compras da categoria.
// Usado por:
//   - pages/dashboard/components/MonthView.jsx
//   - pages/dashboard/components/YearView.jsx

import { fmt } from '../../../shared/utils/format';
import Skeleton from '../../../shared/components/feedback/Skeleton';
import EmptyState from '../../../shared/components/feedback/EmptyState';
import { IconGrid } from '../../../shared/components/icons/index';

// Com `year`, a comparacao e' com o total do ano anterior (em `average`); sem ele, mostra a parte de cada uma no gasto.
function labels(year, hasPrevious) {
  if (!year) return { note: '% da média mensal', spent: 'gasto', over: 'acima da média', average: 'média de 3 meses' };
  if (!hasPrevious) return { note: '% do gasto do ano', spent: `gasto em ${year}` };
  return { note: `% do gasto em ${year - 1}`, spent: `em ${year}`, over: `acima de ${year - 1}`, average: `em ${year - 1}` };
}

export default function CategoriesCard({ categories, loading, onOpen, year, hasPrevious = true }) {
  const text = labels(year, hasPrevious);
  const spentTotal = categories.reduce((sum, c) => sum + c.total, 0);
  // A legenda so' explica o que esta desenhado nas barras.
  const hasAverage = categories.some((c) => c.average > 0);
  const hasOver = categories.some((c) => c.average > 0 && c.total > c.average);
  const max = Math.max(1, ...categories.map((c) => Math.max(c.total, c.average)));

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
              const base = hasPrevious ? c.average : spentTotal;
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
                {text.spent}
              </span>
              {text.over && hasOver && (
                <span>
                  <i className="dash-key dash-key-over" />
                  {text.over}
                </span>
              )}
              {text.average && hasAverage && (
                <span>
                  <i className="dash-key dash-key-avg" />
                  {text.average}
                </span>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
