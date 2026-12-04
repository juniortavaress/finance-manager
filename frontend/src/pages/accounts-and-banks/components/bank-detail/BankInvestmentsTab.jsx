// Aba de investimentos de um banco: posição e movimentações da corretora.
// Usado por: pages/accounts-and-banks/Accounts.jsx

import { useState } from 'react';
import { transactionsApi } from '../../../../api/resources';
import { useFetch } from '../../../../shared/hooks/useFetch';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { useBanks } from '../../../../shared/hooks/resources/useBanks';
import { useAccounts } from '../../../../shared/hooks/resources/useAccounts';
import { monthRange } from '../../../../shared/utils/date';
import { IconSearch, IconSwap } from '../../../../shared/components/icons/index';
import EmptyState from '../../../../shared/components/feedback/EmptyState';
import Select from '../../../../shared/ui/dropdown/Select';
import FilterBar from './FilterBar';
import TransactionRow from './TransactionRow';

const ACCOUNT_TYPE_LABELS = { checking: 'conta corrente', credit_card: 'cartão' };
const MOVEMENT_OPTIONS = [
  { value: '', label: 'Todas as movimentações' },
  { value: 'transfer', label: 'Aportes e transferências' },
  { value: 'trade', label: 'Compras e vendas' },
  { value: 'dividend', label: 'Proventos' },
];

/**
 * Movimentacoes do mes na conta de investimento: aportes, transferencias,
 * compras, vendas e proventos. So' aportes e transferencias sao editados por
 * aqui; os demais sao de consulta (mudam nas telas proprias, que mantem a
 * posicao e o historico de proventos coerentes).
 */
// Sem `account`, lista as movimentacoes de todas as contas de investimento, com o banco de cada uma.
export default function BankInvestmentsTab({ account, month, toolsSlot, search, onSearch, refreshKey, onEdit }) {
  const { banks } = useBanks();
  const { accounts } = useAccounts();
  const debouncedSearch = useDebouncedValue(search.trim(), 400);
  const [movement, setMovement] = useState('');

  // O mes (ou o resultado da busca) aparece inteiro, sem "ver mais", e o
  // resultado anterior fica na tela ate o novo chegar.
  const { data: view } = useFetch(
    async (signal) => {
      // A busca vale para todo o historico, nao so' para o mes selecionado.
      const searching = !!debouncedSearch;
      const { from, to } = searching ? {} : monthRange(month);
      const result = await transactionsApi.listAll(
        {
          account_id: account?.id,
          account_type: account ? undefined : 'investment',
          status: 'confirmed',
          search: debouncedSearch || undefined,
          movement: movement || undefined,
          date_from: from,
          date_to: to,
        },
        signal
      );
      return { ...result, searching, filtering: !!(searching || movement) };
    },
    [account?.id, month, debouncedSearch, movement, refreshKey],
    { cacheKey: 'bank.investments' }
  );

  const accountById = Object.fromEntries(accounts.map((a) => [a.id, a]));
  const bankById = Object.fromEntries(banks.map((b) => [b.id, b]));

  // "De Banco X · conta corrente" numa entrada, "Para ..." numa saida.
  function counterpart(tx) {
    const other = accounts.find((a) => a.id === tx.transfer_pair_account_id);
    if (!other) return 'Transferência';
    const bank = banks.find((b) => b.id === other.bank_id);
    const type = other.investment_account ? 'investimentos' : ACCOUNT_TYPE_LABELS[other.type];
    return `${tx.type === 'income' ? 'De' : 'Para'} ${[bank?.name || other.name, type].filter(Boolean).join(' · ')}`;
  }

  // Como a linha aparece, pelo tipo do lancamento.
  function rowProps(tx) {
    if (tx.transfer_pair_id) return { icon: '🔁', detail: counterpart(tx), onEdit: () => onEdit(tx) };
    if (tx.is_transfer) return { icon: '📈', detail: tx.type === 'income' ? 'Venda' : 'Compra' };
    if (tx.description.startsWith('Provento ')) return { icon: '💰', detail: 'Provento' };
    return { onEdit: () => onEdit(tx) };
  }

  return (
    <>
      <FilterBar
        slot={toolsSlot}
        search={search}
        onSearch={onSearch}
        placeholder="Buscar movimentação..."
        active={!!movement}
      >
        <Select label="Tipo de movimentação" value={movement} onChange={setMovement} options={MOVEMENT_OPTIONS} />
      </FilterBar>

      {!view ? null : view.total === 0 ? (
        <div className="empty-card">
          {view.filtering ? (
            <EmptyState
              icon={IconSearch}
              title="Nenhuma movimentação encontrada"
              subtitle="Tente outra busca ou ajuste os filtros."
            />
          ) : (
            <EmptyState
              icon={IconSwap}
              title="Nenhuma movimentação neste mês"
              subtitle="Aportes, compras, vendas e proventos aparecem aqui."
            />
          )}
        </div>
      ) : (
        <div className="card">
          <h3>Movimentações · {view.total}</h3>
          {view.transactions.map((tx) => (
            <TransactionRow
              key={tx.id}
              transaction={tx}
              currency={(account || accountById[tx.account_id])?.currency}
              bank={account ? undefined : bankById[accountById[tx.account_id]?.bank_id]}
              showYear={view.searching}
              {...rowProps(tx)}
            />
          ))}
        </div>
      )}
    </>
  );
}
