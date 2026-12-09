// Card "Onde está o dinheiro" da Carteira: quanto há em cada tipo de ativo; clicar num tipo filtra a tabela.
// Usado por: pages/investments/portfolio/Portfolio.jsx

import { assetTypeColor, assetTypeLabel } from '../../../../shared/utils/investments/assetTypes';
import Skeleton from '../../../../shared/components/feedback/Skeleton';
import EmptyState from '../../../../shared/components/feedback/EmptyState';
import { IconWallet } from '../../../../shared/components/icons/index';

/** `groups`: [{ key, total }] em ordem decrescente; `selected`: tipo filtrado ('' = todos). */
export default function AllocationCard({ groups, money, loading, selected, onSelect }) {
  const sum = groups.reduce((s, g) => s + g.total, 0) || 1;

  return (
    <section className="card dv-card iv-allocation">
      <div className="dv-head">
        <h2 className="dv-title">Onde está o dinheiro</h2>
      </div>
      <div className="iv-allocation-body">
        {loading ? (
          <Skeleton width="100%" height={180} radius={8} />
        ) : groups.length === 0 ? (
          <EmptyState icon={IconWallet} title="Nenhum ativo na carteira" subtitle="Registre uma compra pelo botão +." />
        ) : (
          <>
            <div className="iv-allocation-bar" aria-hidden="true">
              {groups.map((g) => (
                <span key={g.key} style={{ width: `${(g.total / sum) * 100}%`, background: assetTypeColor(g.key) }} />
              ))}
            </div>
            {groups.map((g) => (
              <button
                type="button"
                key={g.key}
                className={`iv-allocation-row${selected === g.key ? ' active' : ''}`}
                aria-pressed={selected === g.key}
                title={selected === g.key ? 'Mostrar todos os ativos' : `Mostrar só ${assetTypeLabel(g.key)}`}
                onClick={() => onSelect(selected === g.key ? '' : g.key)}
              >
                <i style={{ background: assetTypeColor(g.key) }} />
                <span className="iv-allocation-name">{assetTypeLabel(g.key)}</span>
                <span className="iv-allocation-pct num">{Math.round((g.total / sum) * 100)}%</span>
                <span className="iv-allocation-value num">{money(g.total)}</span>
              </button>
            ))}
          </>
        )}
      </div>
    </section>
  );
}
