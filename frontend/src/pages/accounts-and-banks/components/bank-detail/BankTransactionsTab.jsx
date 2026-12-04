// Aba de transações da conta corrente de um banco, com filtros e "ver mais".
// Usado por: pages/accounts-and-banks/Accounts.jsx

import { useMemo, useState } from 'react';
import { recurringApi, transactionsApi } from '../../../../api/resources';
import { useFetch } from '../../../../shared/hooks/useFetch';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { fmt } from '../../../../shared/utils/format';
import { localIsoDate, monthRange } from '../../../../shared/utils/date';
import { upcomingOccurrences } from '../../utils/upcoming';
import { useShowMore } from '../../hooks/useShowMore';
import FilterBar from './FilterBar';
import { IconSearch, IconSwap } from '../../../../shared/components/icons/index';
import EmptyState from '../../../../shared/components/feedback/EmptyState';
import LoadMoreButton from '../../../../shared/components/lists/LoadMoreButton';
import Select from '../../../../shared/ui/dropdown/Select';
import ConfirmDeleteModal from '../../../../shared/ui/modals/shared/ConfirmDeleteModal';
import { useToast } from '../../../../shared/ui/toast/ToastContext';
import TransactionRow from './TransactionRow';

const PAGE_SIZE = 30;
const TYPE_OPTIONS = [
  { value: '', label: 'Receitas e despesas' },
  { value: 'income', label: 'Só receitas' },
  { value: 'expense', label: 'Só despesas' },
];

function signedAmount(tx) {
  return tx.type === 'income' ? tx.amount : -tx.amount;
}

export default function BankTransactionsTab({
  account,
  categories,
  month,
  isCurrentMonth,
  toolsSlot,
  search,
  onSearch,
  refreshKey,
  onEdit,
  onPaid,
}) {
  const { showSuccess } = useToast();
  const [paying, setPaying] = useState(null);
  const debouncedSearch = useDebouncedValue(search.trim(), 400);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');

  // Tudo o que a lista mostra vem de uma busca so', e o resultado anterior fica
  // na tela ate o novo chegar: nada some e volta.
  const { data: view } = useFetch(
    async (signal) => {
      // A busca vale para todo o historico, nao so' para o mes selecionado.
      const searching = !!debouncedSearch;
      const { from, to } = searching ? {} : monthRange(month);
      const filters = {
        account_id: account.id,
        search: debouncedSearch || undefined,
        category_id: categoryFilter || undefined,
        type: typeFilter || undefined,
        date_from: from,
        date_to: to,
      };
      const [confirmed, scheduled, recurring] = await Promise.all([
        transactionsApi.listAll({ ...filters, status: 'confirmed' }, signal),
        transactionsApi.listAll({ ...filters, status: 'scheduled' }, signal),
        recurringApi.list(),
      ]);

      // Recorrentes que ainda vao vencer no mes: nao existem como lancamento,
      // entao entram junto das agendadas, fora dos totais e do saldo.
      const today = localIsoDate();
      const term = debouncedSearch.toLowerCase();
      const upcoming = upcomingOccurrences(recurring.recurring_transactions || [], {
        accountId: account.id,
        // As previsoes sao calculadas por mes; na busca entram as do mes atual.
        month: searching ? today.slice(0, 7) : month,
        today,
      }).filter(
        (t) =>
          (!term || t.description.toLowerCase().includes(term)) &&
          (!categoryFilter || t.category_id === categoryFilter) &&
          (!typeFilter || t.type === typeFilter)
      );

      const filtering = !!(searching || categoryFilter || typeFilter);
      return {
        key: [month, debouncedSearch, categoryFilter, typeFilter].join('|'),
        confirmed,
        pending: [...scheduled.transactions, ...upcoming].sort((a, b) => b.date.localeCompare(a.date)),
        searching,
        filtering,
        // O saldo corrido so e conhecido a partir de hoje; meses passados nao tem como calcular.
        showBalance: !filtering && isCurrentMonth,
      };
    },
    [account.id, month, debouncedSearch, categoryFilter, typeFilter, refreshKey],
    { cacheKey: 'bank.checking' }
  );

  const [visible, showMore] = useShowMore(view?.key, PAGE_SIZE);

  const rows = useMemo(() => {
    let running = account.balance;
    return (view?.confirmed.transactions || []).map((tx) => {
      const row = { tx, balanceAfter: view.showBalance ? running : undefined };
      running -= signedAmount(tx);
      return row;
    });
  }, [view, account.balance]);

  const categoryOptions = [
    { value: '', label: 'Todas as categorias' },
    ...categories.map((c) => ({ value: c.id, label: c.name })),
  ];

  const empty = view && view.confirmed.total === 0 && view.pending.length === 0;

  async function markPaid() {
    await recurringApi.markPaid(paying.recurringId);
    showSuccess('Marcado como pago — transação criada.');
    setPaying(null);
    onPaid();
  }

  return (
    <>
      <FilterBar
        slot={toolsSlot}
        search={search}
        onSearch={onSearch}
        placeholder="Buscar por descrição..."
        active={!!(categoryFilter || typeFilter)}
      >
        <Select label="Categoria" value={categoryFilter} onChange={setCategoryFilter} options={categoryOptions} />
        <Select label="Tipo" value={typeFilter} onChange={setTypeFilter} options={TYPE_OPTIONS} />
      </FilterBar>

      {empty ? (
        <div className="empty-card">
          <EmptyState
            icon={view.filtering ? IconSearch : IconSwap}
            title="Nenhuma transação encontrada"
            subtitle={view.filtering ? 'Tente outra busca ou ajuste os filtros.' : 'Os lançamentos deste mês aparecem aqui.'}
          />
        </div>
      ) : view ? (
        <div className="card">
          <h3>
            {view.confirmed.total} transações
            <span className="bank-head-extra">
              {' '}
              · <span style={{ color: 'var(--teal)' }}>entradas {fmt(view.confirmed.sum_income, account.currency)}</span> ·{' '}
              <span style={{ color: 'var(--brick)' }}>saídas {fmt(view.confirmed.sum_expense, account.currency)}</span>
            </span>
            {view.pending.length > 0 && <span>{view.pending.length} a vencer</span>}
          </h3>
          {view.pending.map((tx) => (
            <TransactionRow
              key={tx.id}
              transaction={tx}
              currency={account.currency}
              // O atrasado pede acao, entao fica em destaque.
              faded={!tx.overdue}
              showYear={view.searching}
              // Previsto ainda nao e' um lancamento: nao ha o que editar aqui.
              onEdit={tx.note ? undefined : () => onEdit(tx)}
              onPay={tx.payable ? () => setPaying(tx) : undefined}
            />
          ))}
          {rows.slice(0, visible).map(({ tx, balanceAfter }) => (
            <TransactionRow
              key={tx.id}
              transaction={tx}
              currency={account.currency}
              balanceAfter={balanceAfter}
              showYear={view.searching}
              onEdit={() => onEdit(tx)}
            />
          ))}
          <LoadMoreButton shown={Math.min(visible, rows.length)} total={rows.length} onClick={showMore} />
        </div>
      ) : null}

      <ConfirmDeleteModal
        open={!!paying}
        onClose={() => setPaying(null)}
        onConfirm={markPaid}
        title="Marcar como pago"
        message={`Uma transação de ${paying ? fmt(paying.amount, account.currency) : ''} (${paying?.description || ''}) será criada nesta conta com a data de hoje.`}
        confirmLabel="Marcar como pago"
        confirmingLabel="Confirmando..."
        confirmVariant="primary"
        errorFallback="Não foi possível marcar como pago."
      />
    </>
  );
}
