// Linha de uma transação nas listas do banco (ícone, descrição, valor, ações).
// Usado por:
//   - pages/accounts-and-banks/components/AllBanksTabs.jsx
//   - pages/accounts-and-banks/components/bank-detail/BankCardTab.jsx
//   - pages/accounts-and-banks/components/bank-detail/BankInvestmentsTab.jsx
//   - pages/accounts-and-banks/components/bank-detail/BankTransactionsTab.jsx

import { IconCheck, IconPencil } from '../../../../shared/components/icons/index';
import { fmt, fmtDateFull, fmtDateShort } from '../../../../shared/utils/format';

// Sem `onEdit` a linha e' so' de consulta (sem lapis nem clique). `showYear` e'
// para listas que misturam anos, como o resultado de uma busca.
export default function TransactionRow({ transaction, currency, balanceAfter, detail, icon, faded, showYear, bank, onEdit, onPay }) {
  const isIncome = transaction.type === 'income';
  const isTransfer = transaction.is_transfer;
  const category = transaction.category;
  const classes = ['tx-row', onEdit && 'tx-row-clickable', faded && 'tx-row-faded'].filter(Boolean).join(' ');

  return (
    <div className={classes} onClick={onEdit}>
      <div className="tx-left">
        <div className="tx-icon" style={{ background: !isTransfer && isIncome ? 'var(--teal-soft)' : 'var(--bg)' }}>
          {icon || (isTransfer ? '🔁' : transaction.group_icon || category?.icon || '📁')}
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="tx-desc-line">
            <div className="tx-desc">{transaction.description}</div>
            {onEdit && <IconPencil className="tx-edit-icon" />}
            {onPay && (
              <button
                type="button"
                className="tx-pay"
                title="Marcar como pago"
                aria-label={`Marcar ${transaction.description} como pago`}
                onClick={(e) => {
                  e.stopPropagation();
                  onPay();
                }}
              >
                <IconCheck />
              </button>
            )}
            {transaction.overdue && <span className="tx-badge">atrasado</span>}
          </div>
          <div className="tx-meta">
            {bank ? `${bank.name} · ` : ''}{detail || category?.name} · {(showYear ? fmtDateFull : fmtDateShort)(transaction.date)}
            {transaction.status === 'scheduled' ? ' · agendada' : ''}
            {transaction.note ? ` · ${transaction.note}` : ''}
          </div>
        </div>
      </div>
      <div className="tx-right">
        <div className={`tx-val num ${isTransfer ? '' : isIncome ? 'pos' : 'neg'}`}>
          {fmt(isIncome ? transaction.amount : -transaction.amount, currency)}
        </div>
        {balanceAfter !== undefined && (
          <div className="tx-meta num" title="Saldo após este lançamento">
            saldo {fmt(balanceAfter, currency)}
          </div>
        )}
      </div>
    </div>
  );
}
