import { useState } from 'react';
import { IconSearch, IconSliders } from '../../../components/icons';

/**
 * Busca + botao de filtros (so' o icone) das abas do banco. Os campos de filtro
 * vem em `children` e aparecem quando o botao e' aberto; `active` marca o botao
 * quando ha algum filtro aplicado, mesmo com o painel fechado.
 */
export default function FilterBar({ search, onSearch, placeholder, active, children }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="card bank-filters">
      <div className="filter-bar">
        <div className="filter-search">
          <IconSearch />
          <input type="text" placeholder={placeholder} value={search} onChange={(e) => onSearch(e.target.value)} />
        </div>
        <button
          type="button"
          className={`filter-toggle${open ? ' open' : ''}${active ? ' active' : ''}`}
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={active ? 'Filtros (ativos)' : 'Filtros'}
          title="Filtros"
        >
          <IconSliders />
        </button>
      </div>
      {open && (
        <div className="filter-bar" style={{ paddingTop: 0 }}>
          {children}
        </div>
      )}
    </div>
  );
}
