// Faixa de chips para escolher o banco (ou "todos") na página Contas & Bancos.
// Usado por:
//   - pages/accounts-and-banks/Accounts.jsx
//   - pages/installment-purchases/Installments.jsx
//   - pages/recurring-transactions/RecurringTransactions.jsx

import { useState } from 'react';
import BankLogo from '../../../shared/components/banks/BankLogo';
import { IconBank, IconCheck, IconChevronDown } from '../../../shared/components/icons/index';
import { closeOnEscape } from '../../../shared/ui/dropdown/closeOnEscape';
import { useExclusivePopup } from '../../../shared/ui/popups/useExclusivePopup';

/**
 * Faixa de icones de banco acima do seletor de mes: "Todos" e um icone por banco.
 * Clicar filtra a pagina por aquele banco (o cadastro de um novo banco fica no "+" flutuante).
 */
export default function BankStrip({ banks, selectedId, onSelect }) {
  const [open, setOpen] = useState(false);
  useExclusivePopup(open, () => setOpen(false));
  const selected = banks.find((b) => b.id === selectedId);
  const pick = (id) => {
    setOpen(false);
    onSelect(id);
  };

  return (
    <>
    {/* Celular: um botao no topo (banco atual + seta) que abre a lista de bancos. */}
    <div className="bank-switch" onKeyDown={closeOnEscape(open, () => setOpen(false))}>
      <button
        type="button"
        className={`bank-switch-btn${open ? ' open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Trocar de banco"
        onClick={() => setOpen((v) => !v)}
      >
        {selected ? (
          <BankLogo bank={selected} size={26} className="acct-logo acct-chip-logo" />
        ) : (
          <span className="acct-chip-all">
            <IconBank />
          </span>
        )}
        <IconChevronDown />
      </button>
      {open && (
        <>
          <button type="button" className="bank-pop-backdrop" tabIndex={-1} aria-label="Fechar" onClick={() => setOpen(false)} />
          <div className="bank-switch-pop" role="listbox" aria-label="Banco">
            <button type="button" role="option" aria-selected={!selectedId} className={`bank-switch-opt${!selectedId ? ' active' : ''}`} onClick={() => pick(null)}>
              <span className="acct-chip-all">
                <IconBank />
              </span>
              Todos os bancos
              {!selectedId && <IconCheck />}
            </button>
            {banks.map((bank) => (
              <button
                key={bank.id}
                type="button"
                role="option"
                aria-selected={selectedId === bank.id}
                className={`bank-switch-opt${selectedId === bank.id ? ' active' : ''}`}
                onClick={() => pick(bank.id)}
              >
                <BankLogo bank={bank} size={26} className="acct-logo acct-chip-logo" />
                {bank.name}
                {selectedId === bank.id && <IconCheck />}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
    <div className={`acct-strip${selectedId ? ' has-selection' : ''}`} role="group" aria-label="Filtrar por banco">
      <button
        type="button"
        className={`acct-chip${!selectedId ? ' active' : ''}`}
        aria-pressed={!selectedId}
        aria-label="Todos os bancos"
        title="Todos os bancos"
        onClick={() => onSelect(null)}
      >
        <span className="acct-chip-all">
          <IconBank />
        </span>
      </button>
      {banks.map((bank) => (
        <button
          key={bank.id}
          type="button"
          className={`acct-chip${selectedId === bank.id ? ' active' : ''}`}
          aria-pressed={selectedId === bank.id}
          aria-label={bank.name}
          title={bank.name}
          onClick={() => onSelect(bank.id)}
        >
          <BankLogo bank={bank} size={22} className="acct-logo acct-chip-logo" />
        </button>
      ))}
    </div>
    </>
  );
}
