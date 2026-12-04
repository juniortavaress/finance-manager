// Busca de ativo dentro dos formulários de dividendo.
// Usado por:
//   - shared/ui/modals/dividends/DividendModal.jsx
//   - shared/ui/modals/dividends/DividendScheduleModal.jsx

import { useMemo, useState } from 'react';
import { assetLabel } from '../../../utils/dividends';
import { closeOnEscape } from '../../dropdown/closeOnEscape';

/** Busca de ativo com a corretora ao lado de cada nome. */
export default function AssetSearch({ assets, value, onChange, bankOf }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const selected = assets.find((a) => a.id === value);
  const selectedBank = selected ? bankOf(selected) : null;

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return assets
      .filter((a) => !q || `${a.code || ''} ${a.name || ''} ${bankOf(a)?.name || ''}`.toLowerCase().includes(q))
      .sort((a, b) => assetLabel(a).localeCompare(assetLabel(b), 'pt-BR'));
  }, [assets, query, bankOf]);

  function close() {
    setOpen(false);
    setQuery('');
  }

  return (
    <div className="ui-field" onKeyDown={closeOnEscape(open, close)}>
      <span>Ativo</span>
      {open && <button type="button" className="ui-backdrop" tabIndex={-1} aria-label="Fechar lista de ativos" onClick={close} />}
      <div className="ui-control search">
        <span className="dv-swatch" style={{ background: selectedBank?.color_hex || 'var(--line)' }} />
        <input
          type="text"
          aria-label="Buscar ativo"
          placeholder={selected ? assetLabel(selected) : 'Buscar ativo...'}
          autoComplete="off"
          value={open ? query : assetLabel(selected)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
        />
        <span className="ui-hint">{selectedBank?.name}</span>
      </div>
      {open && (
        <div className="ui-options">
          {matches.map((a) => {
            const bank = bankOf(a);
            return (
              <button
                type="button"
                key={a.id}
                className={`ui-option${a.id === value ? ' selected' : ''}`}
                onClick={() => {
                  onChange(a.id);
                  close();
                }}
              >
                <span className="dv-swatch" style={{ background: bank?.color_hex }} />
                <span>{assetLabel(a)}</span>
                <span className="ui-hint">{bank?.name}</span>
              </button>
            );
          })}
          {matches.length === 0 && <span className="ui-option-empty">Nenhum ativo encontrado.</span>}
        </div>
      )}
    </div>
  );
}
