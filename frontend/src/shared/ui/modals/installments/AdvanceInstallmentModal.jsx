// Modal para adiantar parcelas de uma compra parcelada.
// Usado por: pages/installment-purchases/Installments.jsx

import { useEffect, useState } from 'react';
import { installmentsApi } from '../../../../api/resources';
import { useToast } from '../../toast/ToastContext';
import { maskToNumber } from '../../../utils/currency';
import ModalBase from '../ModalBase';
import CurrencyInput from '../../../components/forms/CurrencyInput';
import { useFormError } from '../../../hooks/useFormError';
import Dropdown from '../../dropdown/Dropdown';

export default function AdvanceInstallmentModal({ open, onClose, onDone, plan, scheduledCount }) {
  const { showSuccess, showError } = useToast();
  const [count, setCount] = useState(1);
  const [totalAmount, setTotalAmount] = useState('');
  const [, setError] = useFormError();
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCount(Math.min(1, scheduledCount));
    setTotalAmount('');
    setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, plan]);

  if (!open) return null;

  async function handleAdvance(e) {
    e.preventDefault();
    setError('');
    const numericTotal = maskToNumber(totalAmount);
    if (count <= 0 || count > scheduledCount) return setError('Quantidade de parcelas inválida.');
    if (numericTotal <= 0) return setError('Informe o valor total a pagar.');

    setSubmitting(true);
    try {
      await installmentsApi.advance(plan.id, { count, total_amount: numericTotal });
      showSuccess('Parcelas adiantadas com sucesso.');
      onDone();
    } catch (err) {
      const message = err.message || 'Não foi possível adiantar as parcelas.';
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
      title="Adiantar parcelas"
      size="sm"
      onSubmit={handleAdvance}
      footer={<><div className="btn btn-ghost" onClick={onClose}>
              Cancelar
            </div>
            <button className="btn btn-primary" type="submit" disabled={submitting}>
              {submitting ? 'Confirmando...' : 'Confirmar'}
            </button></>}
    >
          <p style={{ fontSize: 13.5, color: 'var(--ink-soft)', marginBottom: 14 }}>{plan?.description}</p>

          <div className="field-row">
            <div className="field">
              <label>Quantidade de parcelas</label>
              <Dropdown value={count} onChange={(e) => setCount(Number(e.target.value))}>
                {Array.from({ length: scheduledCount }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </Dropdown>
            </div>
            <div className="field">
              <label>Valor total a pagar</label>
              <CurrencyInput value={totalAmount} onChange={setTotalAmount} />
            </div>
          </div>
    </ModalBase>
  );
}
