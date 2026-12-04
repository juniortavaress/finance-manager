// Faixa de chips para escolher o banco (ou "todos") na página Contas & Bancos.
// Usado por:
//   - pages/accounts-and-banks/Accounts.jsx
//   - pages/installment-purchases/Installments.jsx
//   - pages/recurring-transactions/RecurringTransactions.jsx

import BankLogo from '../../../shared/components/banks/BankLogo';
import { IconBank, IconPlus } from '../../../shared/components/icons/index';

/**
 * Faixa de icones de banco acima do seletor de mes: "Todos" e um icone por banco.
 * Clicar filtra a pagina por aquele banco; o "+" (so' com `onNew`) abre o cadastro de um novo banco.
 */
export default function BankStrip({ banks, selectedId, onSelect, onNew }) {
  return (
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
      {onNew && (
        <button type="button" className="acct-chip" aria-label="Novo banco" title="Novo banco" onClick={onNew}>
          <span className="acct-chip-new">
            <IconPlus />
          </span>
        </button>
      )}
    </div>
  );
}
