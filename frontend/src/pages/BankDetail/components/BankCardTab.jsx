import { useMemo, useState } from 'react';
import { creditCardsApi } from '../../../api/resources';
import { useFetch } from '../../../hooks/useFetch';
import { fmt } from '../../../utils/format';
import { IconCard, IconSearch } from '../../../components/icons';
import EmptyState from '../../../components/EmptyState';
import Skeleton from '../../../components/Skeleton';
import Select from '../../../components/Select';
import FilterBar from './FilterBar';
import TransactionRow from './TransactionRow';

const PLAN_OPTIONS = [
  { value: '', label: 'À vista e parceladas' },
  { value: 'single', label: 'Só à vista' },
  { value: 'installment', label: 'Só parceladas' },
];

export default function BankCardTab({ cardId, invoice, currency, categories, refreshKey, onEdit }) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [planFilter, setPlanFilter] = useState('');
  const { data, loading } = useFetch(
    (signal) => (invoice ? creditCardsApi.invoice(cardId, invoice.id, signal) : Promise.resolve(null)),
    [cardId, invoice?.id, refreshKey]
  );

  // A fatura vem inteira (e sem ordem definida), entao busca, filtros e a
  // ordenacao do mais recente para o mais antigo sao aplicados aqui mesmo.
  const items = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (data?.invoice?.transactions || [])
      .filter(
        (t) =>
          (!term || t.description.toLowerCase().includes(term) || t.category?.name.toLowerCase().includes(term)) &&
          (!categoryFilter || t.category_id === categoryFilter) &&
          (!planFilter || (planFilter === 'installment') === !!t.installment_plan_id)
      )
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [data, search, categoryFilter, planFilter]);
  const total = items.reduce((sum, t) => sum + (t.type === 'expense' ? t.amount : -t.amount), 0);

  const categoryOptions = [
    { value: '', label: 'Todas as categorias' },
    ...categories.map((c) => ({ value: c.id, label: c.name })),
  ];

  const empty = !loading && items.length === 0;
  const filtering = !!(search.trim() || categoryFilter || planFilter);

  return (
    <>
      <FilterBar
        search={search}
        onSearch={setSearch}
        placeholder="Buscar por descrição..."
        active={!!(categoryFilter || planFilter)}
      >
        <Select compact label="Categoria" value={categoryFilter} onChange={setCategoryFilter} options={categoryOptions} />
        <Select compact label="Parcelamento" value={planFilter} onChange={setPlanFilter} options={PLAN_OPTIONS} />
      </FilterBar>

      <div className="card">
        {empty ? (
          <div className="empty-card">
            <EmptyState icon={filtering ? IconSearch : IconCard} title="Nenhuma compra encontrada" />
          </div>
        ) : loading && !data ? (
          <Skeleton width={260} height={16} style={{ marginBottom: 8 }} />
        ) : (
          <h3>
            {items.length} compras na fatura · <span style={{ color: 'var(--brick)' }}>{fmt(total, currency)}</span>
          </h3>
        )}
        {items.map((tx) => (
          <TransactionRow key={tx.id} transaction={tx} currency={currency} onEdit={() => onEdit(tx)} />
        ))}
      </div>
    </>
  );
}
