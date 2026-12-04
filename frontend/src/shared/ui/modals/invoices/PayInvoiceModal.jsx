// Modal para pagar uma fatura de cartão escolhendo a conta de origem.
// Usado por: pages/accounts-and-banks/Accounts.jsx

import { useEffect, useState } from 'react';
import { creditCardsApi } from '../../../../api/resources';
import { useToast } from '../../toast/ToastContext';
import { fmt } from '../../../utils/format';
import ModalBase from '../ModalBase';
import { useFormError } from '../../../hooks/useFormError';
import Dropdown from '../../dropdown/Dropdown';

export default function PayInvoiceModal({ open, onClose, onPaid, card, invoice, bankName, bankId, checkingAccounts = [] }) {
  const { showSuccess, showError } = useToast();

  const [accountId, setAccountId] = useState('');
  const [, setError] = useFormError();
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    const sameBank = checkingAccounts.find((a) => a.bank_id === bankId);
    setAccountId(sameBank?.id || checkingAccounts[0]?.id || '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, invoice]);

  if (!open) return null;

  const outstanding = invoice ? invoice.total_amount - invoice.paid_amount : 0;

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!accountId) return setError('Selecione a conta de origem.');

    setSubmitting(true);
    try {
      await creditCardsApi.payInvoice(card.id, invoice.id, { account_id: accountId });
      showSuccess('Fatura paga com sucesso.');
      onPaid?.();
    } catch (err) {
      const message = err.message || 'Não foi possível pagar a fatura.';
      setError(message);
      showError(message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalBase
      open={open}
      onClose={onClose}
      title="Pagar fatura"
      size="sm"
      onSubmit={handleSubmit}
      footer={<><div className="btn btn-ghost" onClick={onClose}>
              Cancelar
            </div>
            <button className="btn btn-primary" type="submit" disabled={submitting}>
              {submitting ? 'Pagando...' : 'Confirmar pagamento'}
            </button></>}
    >
          <p style={{ fontSize: 13.5, color: 'var(--ink-soft)', marginBottom: 14 }}>
            Fatura {bankName} — saldo em aberto: <strong>{fmt(outstanding)}</strong>. O valor será debitado da conta
            escolhida.
          </p>

          <div className="field">
            <label>Conta de origem</label>
            <Dropdown value={accountId} onChange={(e) => setAccountId(e.target.value)}>
              {checkingAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Dropdown>
          </div>
    </ModalBase>
  );
}
