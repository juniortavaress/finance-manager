import { useEffect, useMemo, useState } from 'react';
import { creditCardsApi, transactionsApi } from '../../../api/resources';
import { useFetch } from '../../../hooks/useFetch';
import { useDebouncedValue } from '../../../hooks/useDebouncedValue';
import { fmt } from '../../../utils/format';
import { IconCard, IconSearch } from '../../../components/icons';
import EmptyState from '../../../components/EmptyState';
import LoadMoreButton from '../../../components/LoadMoreButton';
import Select from '../../../components/Select';
import FilterBar from './FilterBar';
import TransactionRow from './TransactionRow';

const PAGE_SIZE = 30;
const PLAN_OPTIONS = [
  { value: '', label: 'À vista e parceladas' },
  { value: 'single', label: 'Só à vista' },
  { value: 'installment', label: 'Só parceladas' },
];

export default function BankCardTab({
  cardId,
  accountId,
  invoice,
  invoicesLoading,
  currency,
  categories,
  toolsSlot,
  search,
  onSearch,
  refreshKey,
  onEdit,
}) {
  const debouncedSearch = useDebouncedValue(search.trim(), 400);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [planFilter, setPlanFilter] = useState('');
  const [page, setPage] = useState(1);
  const [accumulated, setAccumulated] = useState([]);
  // A busca vale para todas as faturas, nao so' para a selecionada.
  const searching = !!debouncedSearch;

  const { data, loading: invoiceLoading } = useFetch(
    (signal) => (invoice ? creditCardsApi.invoice(cardId, invoice.id, signal) : Promise.resolve(null)),
    [cardId, invoice?.id, refreshKey]
  );

  useEffect(() => {
    setPage(1);
    setAccumulated([]);
  }, [accountId, debouncedSearch, categoryFilter, planFilter, refreshKey]);

  const { data: searchData, loading: searchLoading } = useFetch(
    (signal) =>
      searching
        ? transactionsApi.list(
            {
              account_id: accountId,
              search: debouncedSearch,
              category_id: categoryFilter || undefined,
              is_installment: planFilter ? planFilter === 'installment' : undefined,
              page,
              page_size: PAGE_SIZE,
            },
            signal
          )
        : Promise.resolve(null),
    [accountId, debouncedSearch, categoryFilter, planFilter, page, refreshKey]
  );

  useEffect(() => {
    if (!searchData) return;
    setAccumulated((prev) => (page === 1 ? searchData.transactions : [...prev, ...searchData.transactions]));
  }, [searchData, page]);

  // A fatura vem inteira (e sem ordem definida), entao os filtros e a
  // ordenacao do mais recente para o mais antigo sao aplicados aqui mesmo.
  const invoiceItems = useMemo(
    () =>
      (data?.invoice?.transactions || [])
        .filter(
          (t) =>
            (!categoryFilter || t.category_id === categoryFilter) &&
            (!planFilter || (planFilter === 'installment') === !!t.installment_plan_id)
        )
        .sort((a, b) => b.date.localeCompare(a.date)),
    [data, categoryFilter, planFilter]
  );

  const items = searching ? accumulated : invoiceItems;
  const count = searching ? searchData?.total || 0 : items.length;
  const total = searching
    ? (searchData?.sum_expense || 0) - (searchData?.sum_income || 0)
    : items.reduce((sum, t) => sum + (t.type === 'expense' ? t.amount : -t.amount), 0);
  // Sem a lista de faturas ainda nao da' para dizer que esta' vazia.
  const loading = searching ? searchLoading : invoiceLoading || (invoicesLoading && !invoice);
  const waiting = searching ? accumulated.length === 0 && (loading || !searchData) : loading && !data;

  const categoryOptions = [
    { value: '', label: 'Todas as categorias' },
    ...categories.map((c) => ({ value: c.id, label: c.name })),
  ];

  // Na busca, so' depois da resposta, para o vazio nao piscar antes dela.
  const empty = !loading && (searching ? searchData?.total === 0 : items.length === 0);
  const filtering = !!(searching || categoryFilter || planFilter);

  return (
    <>
      <FilterBar
        slot={toolsSlot}
        search={search}
        onSearch={onSearch}
        placeholder="Buscar por descrição..."
        active={!!(categoryFilter || planFilter)}
      >
        <Select label="Categoria" value={categoryFilter} onChange={setCategoryFilter} options={categoryOptions} />
        <Select label="Parcelamento" value={planFilter} onChange={setPlanFilter} options={PLAN_OPTIONS} />
      </FilterBar>

      {empty ? (
        <div className="empty-card">
          <EmptyState
            icon={filtering ? IconSearch : IconCard}
            title="Nenhuma compra encontrada"
            subtitle={filtering ? 'Tente outra busca ou ajuste os filtros.' : 'As compras da fatura deste mês aparecem aqui.'}
          />
        </div>
      ) : waiting ? null : (
        <div className="card">
          <h3>
            {count} compras {searching ? 'em todas as faturas' : 'na fatura'} ·{' '}
            <span style={{ color: 'var(--brick)' }}>{fmt(total, currency)}</span>
          </h3>
          {items.map((tx) => (
            <TransactionRow key={tx.id} transaction={tx} currency={currency} showYear={searching} onEdit={() => onEdit(tx)} />
          ))}
          {searching && (
            <LoadMoreButton
              shown={accumulated.length}
              total={count}
              loading={searchLoading}
              onClick={() => setPage((p) => p + 1)}
            />
          )}
        </div>
      )}
    </>
  );
}
