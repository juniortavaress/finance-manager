// Modal com o saldo total quebrado por banco.
// Usado por: pages/dashboard/components/DashboardHeader.jsx

import { dashboardApi } from '../../../../api/resources';
import { useFetch } from '../../../hooks/useFetch';
import { fmt } from '../../../utils/format';
import ModalBase from '../ModalBase';
import EmptyState from '../../../components/feedback/EmptyState';
import { IconBank } from '../../../components/icons/index';

export default function BalanceByBankModal({ open, onClose }) {
  const { data, loading } = useFetch(() => dashboardApi.balanceByBank(), []);
  const banks = data?.banks || [];

  return (
    <ModalBase
      open={open}
      onClose={onClose}
      title="Saldo total"
      size="lg"
      scroll
    >
          {!loading && banks.length === 0 && <div className="empty-card"><EmptyState icon={IconBank} title="Nenhum banco cadastrado" /></div>}
          {banks.flatMap(({ bank, balances }) =>
            (balances || []).map((b) => (
              <div className="bank-row" key={`${bank.id}-${b.currency}`}>
                <div className="bank-id">
                  <span className="bank-chip" style={{ background: bank.color_hex }} />
                  <div>
                    <div className="bank-name">{bank.name}</div>
                    <div className="bank-sub">
                      Conta corrente{b.currency !== 'BRL' ? ` · ${b.currency}` : ''}
                    </div>
                  </div>
                </div>
                <div className="bank-val num">{fmt(b.balance, b.currency)}</div>
              </div>
            ))
          )}
    </ModalBase>
  );
}
