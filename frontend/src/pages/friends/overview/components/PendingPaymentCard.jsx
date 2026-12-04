// Card de um pagamento pendente de confirmação (confirmar ou recusar).
// Usado por: pages/friends/overview/FriendsOverview.jsx

import { useState } from 'react';
import { fmt } from '../../../../shared/utils/format';
import Dropdown from '../../../../shared/ui/dropdown/Dropdown';

/**
 * Card de pendencia reusado para dois casos: "vincular pagamento que eu fiz"
 * (despesa criada com outra pessoa marcada como pagadora, ou minha propria
 * despesa sem conta ainda) e "confirmar recebimento" (settlement em que sou
 * o receiver). Mesma UI -- texto + seletor de conta e categoria proprios +
 * botao confirmar. `kind` define se a categoria e de despesa ou receita.
 */
export default function PendingPaymentCard({
  label,
  amount,
  accountIdDefault,
  kind = 'expense',
  onConfirm,
  checkingAccounts,
  creditCardAccounts,
  expenseCategories,
  incomeCategories,
}) {
  const categories = kind === 'income' ? incomeCategories : expenseCategories;
  const [accountId, setAccountId] = useState(accountIdDefault || checkingAccounts?.[0]?.id || '');
  const [categoryId, setCategoryId] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleConfirm() {
    if (!accountId || !categoryId) return;
    setSubmitting(true);
    try {
      await onConfirm(accountId, categoryId);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="pending-payment-card">
      <div className="pending-payment-info">
        <div className="pending-payment-label">{label}</div>
        <div className="pending-payment-amount num">{fmt(amount)}</div>
      </div>
      <div className="pending-payment-actions">
        <Dropdown value={accountId} onChange={(e) => setAccountId(e.target.value)}>
          <optgroup label="Contas correntes">
            {(checkingAccounts || []).map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </optgroup>
          {kind === 'expense' && (
            <optgroup label="Cartões de crédito">
              {(creditCardAccounts || []).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </optgroup>
          )}
        </Dropdown>
        <Dropdown value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          <option value="">Categoria...</option>
          {(categories || []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.icon} {c.name}
            </option>
          ))}
        </Dropdown>
        <button
          type="button"
          className="btn btn-primary"
          disabled={submitting || !accountId || !categoryId}
          onClick={handleConfirm}
        >
          {submitting ? 'Confirmando...' : 'Confirmar'}
        </button>
      </div>
    </div>
  );
}
