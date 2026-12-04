// Modal com as faturas de cartão em aberto.
// Usado por: pages/dashboard/Dashboard.jsx

import { dashboardApi } from '../../../../api/resources';
import { useFetch } from '../../../hooks/useFetch';
import { fmt, fmtDateShort } from '../../../utils/format';
import ModalBase from '../ModalBase';
import { localIsoDate } from '../../../utils/date';

export default function InvoicesDrilldownModal({ open, onClose }) {
  const { data, loading } = useFetch(() => dashboardApi.periodInvoices(), []);
  const invoices = data?.invoices || [];

  return (
    <ModalBase
      open={open}
      onClose={onClose}
      title="Faturas em aberto"
      size="lg"
      scroll
    >
          {!loading && invoices.length === 0 && <div className="empty-state">Nenhuma fatura em aberto.</div>}
          {invoices.map((inv) => {
            const isLate = inv.due_date < localIsoDate();
            return (
              <div className="fat-row" key={inv.id}>
                <div>
                  <div className="fat-bank">{inv.bank_name} · cartão</div>
                  <div className="fat-due">vence {fmtDateShort(inv.due_date)}</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className="fat-val num">{fmt(inv.outstanding_amount)}</div>
                  <span className={`badge ${isLate ? 'danger' : 'warn'}`}>{isLate ? 'atrasada' : 'aberta'}</span>
                </div>
              </div>
            );
          })}
    </ModalBase>
  );
}
