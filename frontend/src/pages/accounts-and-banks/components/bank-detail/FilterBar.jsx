// Barra de filtros da lista de transações (busca, categoria, datas, tipo).
// Usado por:
//   - pages/accounts-and-banks/components/AllBanksTabs.jsx
//   - pages/accounts-and-banks/components/bank-detail/BankCardTab.jsx
//   - pages/accounts-and-banks/components/bank-detail/BankInvestmentsTab.jsx
//   - pages/accounts-and-banks/components/bank-detail/BankTransactionsTab.jsx
//   - pages/installment-purchases/Installments.jsx
//   - pages/recurring-transactions/RecurringTransactions.jsx

import { useContext, useState } from 'react';
import { createPortal } from 'react-dom';
import { IconSearch, IconSliders } from '../../../../shared/components/icons/index';
import { closeOnEscape } from '../../../../shared/ui/dropdown/closeOnEscape';
import MonthSelector from '../../../../shared/components/period/MonthSelector';
import { MonthFilterContext } from './monthFilterContext';
import { useExclusivePopup } from '../../../../shared/ui/popups/useExclusivePopup';

/**
 * Busca das abas do banco, com o botao de filtros (so' o icone) dentro dela.
 * Aparece na linha das abas, no elemento `slot`; os campos de filtro vem em
 * `children` e abrem num pop-up sob o botao. `active` marca o botao quando ha
 * algum filtro aplicado, mesmo com o pop-up fechado.
 */
export default function FilterBar({ slot, search, onSearch, placeholder, active, children }) {
  const [open, setOpen] = useState(false);
  // No celular o mes escolhe-se aqui dentro (no desktop fica ao lado do titulo).
  const monthCtx = useContext(MonthFilterContext);
  const hasPopup = !!children || !!monthCtx;
  useExclusivePopup(open, () => setOpen(false));

  const tools = (
    <div className="bank-filter-wrap" onKeyDown={closeOnEscape(open, () => setOpen(false))}>
      <div className="bank-search">
        <label>
          <IconSearch aria-hidden="true" />
          <input
            type="text"
            placeholder={placeholder}
            aria-label={placeholder}
            value={search}
            onChange={(e) => onSearch(e.target.value)}
          />
        </label>
        {hasPopup && (
        <button
          type="button"
          className={`filter-toggle${open ? ' open' : ''}${active ? ' active' : ''}${children ? '' : ' mobile-only-toggle'}`}
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={active ? 'Filtros (ativos)' : 'Filtros'}
          title="Filtros"
        >
          <IconSliders />
        </button>
        )}
      </div>
      {open && hasPopup && (
        <>
          <button
            type="button"
            className="bank-pop-backdrop"
            tabIndex={-1}
            aria-label="Fechar filtros"
            onClick={() => setOpen(false)}
          />
          <div className="bank-filter-pop">
            {monthCtx && (
              <div className="bank-filter-month">
                <span>Mês</span>
                <MonthSelector month={monthCtx.month} onChange={monthCtx.onChange} disabled={monthCtx.disabled} title={monthCtx.title} />
              </div>
            )}
            {children}
          </div>
        </>
      )}
    </div>
  );

  return slot ? createPortal(tools, slot) : null;
}
