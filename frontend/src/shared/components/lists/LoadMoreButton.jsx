// Botão "ver mais" no fim das listas paginadas.
// Usado por:
//   - pages/accounts-and-banks/components/AllBanksTabs.jsx
//   - pages/accounts-and-banks/components/bank-detail/BankCardTab.jsx
//   - pages/accounts-and-banks/components/bank-detail/BankTransactionsTab.jsx
//   - pages/admin/audit-log/AuditLog.jsx
//   - pages/admin/users/AdminUsers.jsx

import { IconChevronDown } from '../icons/index';

export default function LoadMoreButton({ shown, total, onClick, loading }) {
  if (!total || shown >= total) return null;

  return (
    <div className="load-more-row">
      <button type="button" className="load-more-btn" onClick={onClick} disabled={loading}>
        {loading ? 'Carregando...' : `ver mais (${shown} de ${total})`}
        <IconChevronDown style={{ width: 11, height: 11 }} />
      </button>
    </div>
  );
}
