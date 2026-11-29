import { useEffect, useMemo, useState } from 'react';
import { recurringApi, transactionsApi } from '../../../api/resources';
import { useFetch } from '../../../hooks/useFetch';
import { useDebouncedValue } from '../../../hooks/useDebouncedValue';
import { fmt } from '../../../utils/format';
import { localIsoDate, monthRange } from '../../../utils/date';
import { upcomingOccurrences } from '../utils/upcoming';
import FilterBar from './FilterBar';
import { IconSearch, IconSwap } from '../../../components/icons';
import EmptyState from '../../../components/EmptyState';
import LoadMoreButton from '../../../components/LoadMoreButton';
import Select from '../../../components/Select';
import ConfirmDeleteModal from '../../../components/modals/ConfirmDeleteModal';
import { useToast } from '../../../context/ToastContext';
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
  // A busca vale para todo o historico, nao so' para o mes selecionado.
  const searching = !!debouncedSearch;
  const { from: dateFrom, to: dateTo } = searching ? {} : monthRange(month);
  const [page, setPage] = useState(1);
  const [accumulated, setAccumulated] = useState([]);

  useEffect(() => {
    setPage(1);
    setAccumulated([]);
  }, [debouncedSearch, categoryFilter, typeFilter, dateFrom, dateTo, account.id, refreshKey]);

  const { data, loading } = useFetch(
    (signal) =>
      transactionsApi.list(
        {
          account_id: account.id,
          status: 'confirmed',
          search: debouncedSearch || undefined,
          category_id: categoryFilter || undefined,
          type: typeFilter || undefined,
          date_from: dateFrom || undefined,
          date_to: dateTo || undefined,
          page,
          page_size: PAGE_SIZE,
        },
        signal
      ),
    [account.id, debouncedSearch, categoryFilter, typeFilter, dateFrom, dateTo, page, refreshKey]
  );

  useEffect(() => {
    if (!data) return;
    setAccumulated((prev) => (page === 1 ? data.transactions : [...prev, ...data.transactions]));
  }, [data, page]);

  // Agendadas do mes vem a parte: aparecem apagadas no topo e ficam fora dos
  // totais e do saldo, que contam so' o que ja foi confirmado.
  const { data: scheduledData, loading: scheduledLoading } = useFetch(
    (signal) =>
      transactionsApi.list(
        {
          account_id: account.id,
          status: 'scheduled',
          search: debouncedSearch || undefined,
          category_id: categoryFilter || undefined,
          type: typeFilter || undefined,
          date_from: dateFrom || undefined,
          date_to: dateTo || undefined,
          page_size: 200,
        },
        signal
      ),
    [account.id, debouncedSearch, categoryFilter, typeFilter, dateFrom, dateTo, refreshKey]
  );
  // O filtro por conta evita mostrar as do banco anterior enquanto o novo carrega.
  const scheduled = (scheduledData?.transactions || []).filter((t) => t.account_id === account.id);

  // Recorrentes que ainda vao vencer no mes: nao existem como lancamento, entao
  // entram junto das agendadas, tambem fora dos totais e do saldo.
  const { data: recurringData, loading: recurringLoading } = useFetch(() => recurringApi.list(), [refreshKey]);
  const term = debouncedSearch.toLowerCase();
  const today = localIsoDate();
  const upcoming = upcomingOccurrences(recurringData?.recurring_transactions || [], {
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
  const pending = [...scheduled, ...upcoming].sort((a, b) => b.date.localeCompare(a.date));

  // O saldo corrido so e conhecido a partir de hoje; meses passados nao tem como calcular.
  const hasFilters = !!(searching || categoryFilter || typeFilter || !isCurrentMonth);

  const rows = useMemo(() => {
    let running = account.balance;
    return accumulated.map((tx) => {
      const row = { tx, balanceAfter: hasFilters ? undefined : running };
      running -= signedAmount(tx);
      return row;
    });
  }, [accumulated, account.balance, hasFilters]);

  const categoryOptions = [
    { value: '', label: 'Todas as categorias' },
    ...categories.map((c) => ({ value: c.id, label: c.name })),
  ];

  // So' depois de todas as buscas, para o vazio nao piscar enquanto carregam.
  const empty = !loading && !scheduledLoading && !recurringLoading && data?.total === 0 && pending.length === 0;
  const filtering = !!(debouncedSearch || categoryFilter || typeFilter);
  // Sem linhas ainda nao se desenha o card: se o mes estiver vazio, ele
  // apareceria so' para sumir em seguida.
  const waiting = accumulated.length === 0 && (loading || scheduledLoading || recurringLoading);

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
            icon={filtering ? IconSearch : IconSwap}
            title="Nenhuma transação encontrada"
            subtitle={filtering ? 'Tente outra busca ou ajuste os filtros.' : 'Os lançamentos deste mês aparecem aqui.'}
          />
        </div>
      ) : waiting ? null : (
        <div className="card">
          <h3>
            {data?.total || 0} transações ·{' '}
            <span style={{ color: 'var(--teal)' }}>entradas {fmt(data?.sum_income || 0, account.currency)}</span> ·{' '}
            <span style={{ color: 'var(--brick)' }}>saídas {fmt(data?.sum_expense || 0, account.currency)}</span>
            {pending.length > 0 && <span>{pending.length} a vencer</span>}
          </h3>
          {pending.map((tx) => (
            <TransactionRow
              key={tx.id}
              transaction={tx}
              currency={account.currency}
              // O atrasado pede acao, entao fica em destaque.
              faded={!tx.overdue}
              showYear={searching}
              // Previsto ainda nao e' um lancamento: nao ha o que editar aqui.
              onEdit={tx.note ? undefined : () => onEdit(tx)}
              onPay={tx.payable ? () => setPaying(tx) : undefined}
            />
          ))}
          {rows.map(({ tx, balanceAfter }) => (
            <TransactionRow
              key={tx.id}
              transaction={tx}
              currency={account.currency}
              balanceAfter={balanceAfter}
              showYear={searching}
              onEdit={() => onEdit(tx)}
            />
          ))}
          <LoadMoreButton
            shown={accumulated.length}
            total={data?.total || 0}
            loading={loading}
            onClick={() => setPage((p) => p + 1)}
          />
        </div>
      )}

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
