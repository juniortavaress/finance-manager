// Campo de seleção com rótulo e visual do app (versão por lista de opções).
// Usado por:
//   - pages/accounts-and-banks/components/AllBanksTabs.jsx
//   - pages/accounts-and-banks/components/bank-detail/BankCardTab.jsx
//   - pages/accounts-and-banks/components/bank-detail/BankInvestmentsTab.jsx
//   - pages/accounts-and-banks/components/bank-detail/BankTransactionsTab.jsx
//   - shared/ui/modals/dividends/DividendModal.jsx
//   - shared/ui/modals/dividends/DividendScheduleModal.jsx

import { useEffect, useRef, useState } from 'react';
import { closeOnEscape } from './closeOnEscape';
import { IconChevronDown } from '../../components/icons/index';

/**
 * Lista suspensa com a identidade visual do app (substitui o <select> nativo).
 * `compact` e' a versao das barras de filtro: menor e sem rotulo visivel (o
 * `label` continua sendo anunciado por leitores de tela).
 */
export default function Select({ label, value, options, onChange, compact = false, className = '' }) {
  const [open, setOpen] = useState(false);
  const fieldRef = useRef(null);

  // So' uma lista aberta por vez: um clique fora deste campo (inclusive em outra
  // lista, que fica acima do fundo clicavel) fecha a daqui.
  useEffect(() => {
    if (!open) return;
    function closeIfOutside(e) {
      if (!fieldRef.current?.contains(e.target)) setOpen(false);
    }
    document.addEventListener('click', closeIfOutside, true);
    return () => document.removeEventListener('click', closeIfOutside, true);
  }, [open]);

  const selected = options.find((o) => o.value === value);
  const classes = ['ui-field', compact && 'compact', className].filter(Boolean).join(' ');

  return (
    <div ref={fieldRef} className={classes} onKeyDown={closeOnEscape(open, () => setOpen(false))}>
      {!compact && <span>{label}</span>}
      {open && (
        <button type="button" className="ui-backdrop" tabIndex={-1} aria-label="Fechar lista" onClick={() => setOpen(false)} />
      )}
      <button
        type="button"
        className={`ui-control${open ? ' open' : ''}`}
        aria-expanded={open}
        aria-label={`${label}: ${selected?.label || ''}`}
        onClick={() => setOpen((o) => !o)}
      >
        <span>{selected?.label}</span>
        <IconChevronDown aria-hidden="true" />
      </button>
      {open && (
        <div className="ui-options">
          {options.map((o) => (
            <button
              type="button"
              key={o.value}
              className={`ui-option${o.value === value ? ' selected' : ''}`}
              aria-pressed={o.value === value}
              onClick={() => {
                onChange(o.value);
                setOpen(false);
              }}
            >
              <span>{o.label}</span>
              <span className="check" aria-hidden="true">
                {o.value === value ? '✓' : ''}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
