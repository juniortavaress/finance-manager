// Seção Bancos das Configurações: cadastrar, editar e arquivar bancos.
// Usado por: pages/settings/Settings.jsx

import { useMemo, useState } from 'react';
import { useBanks } from '../../../shared/hooks/resources/useBanks';
import { useAccounts } from '../../../shared/hooks/resources/useAccounts';
import { sortBanks } from '../../../shared/utils/accounts';
import BankLogo from '../../../shared/components/banks/BankLogo';
import { IconPencil, IconBank } from '../../../shared/components/icons/index';
import BankConfigModal from '../../../shared/ui/modals/accounts/BankConfigModal';
import EmptyState from '../../../shared/components/feedback/EmptyState';

function accountsSummary(bankAccounts) {
  const parts = [];
  if (bankAccounts.some((a) => a.type === 'checking')) parts.push('Conta corrente');
  if (bankAccounts.some((a) => a.type === 'credit_card')) parts.push('Cartão de crédito');
  if (bankAccounts.some((a) => !!a.investment_account)) parts.push('Investimentos');
  return parts.join(' · ') || 'Sem contas';
}

/** Edicao dos bancos: nome, cor e as contas de cada um (corrente, cartao e investimento). */
export default function BanksSection() {
  const { banks, reload: reloadBanks } = useBanks();
  const { accounts, reload: reloadAccounts } = useAccounts();
  const [editing, setEditing] = useState(null);
  const sortedBanks = useMemo(() => sortBanks(banks), [banks]);
  const accountsOf = (bank) => accounts.filter((a) => a.bank_id === bank.id);

  return (
    <>
      <div className="set-section-head">
        <div>
          <h2>Bancos</h2>
          <p>Nome, cor e contas de cada banco. Para cadastrar um novo, use o + na tela de Contas &amp; Bancos.</p>
        </div>
      </div>

      <div className="set-card set-list">
        {sortedBanks.length === 0 && <div className="empty-card"><EmptyState icon={IconBank} title="Nenhum banco cadastrado ainda" /></div>}
        {sortedBanks.map((bank) => (
          <div className="set-row" key={bank.id}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
              <BankLogo bank={bank} size={32} className="bank-logo" />
              <div>
                <div className="set-row-title">{bank.name}</div>
                <div className="set-row-sub">{accountsSummary(accountsOf(bank))}</div>
              </div>
            </div>
            <button type="button" title="Editar banco" aria-label={`Editar ${bank.name}`} className="set-icon-btn" onClick={() => setEditing(bank)}>
              <IconPencil style={{ width: 14, height: 14 }} />
            </button>
          </div>
        ))}
      </div>

      <BankConfigModal
        open={!!editing}
        bank={editing}
        creditCardAccount={editing ? accounts.find((a) => a.bank_id === editing.id && a.type === 'credit_card') : null}
        checkingAccount={editing ? accounts.find((a) => a.bank_id === editing.id && a.type === 'checking') : null}
        investmentAccount={editing ? accounts.find((a) => a.bank_id === editing.id && !!a.investment_account) : null}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          reloadBanks();
          reloadAccounts();
        }}
      />
    </>
  );
}
