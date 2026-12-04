// Aba de cartão de crédito de um banco: faturas e gastos do cartão.
// Usado por: pages/accounts-and-banks/Accounts.jsx

import { useState } from 'react';
import { creditCardsApi, transactionsApi } from '../../../../api/resources';
import { useFetch } from '../../../../shared/hooks/useFetch';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { fmt } from '../../../../shared/utils/format';
import { useShowMore } from '../../hooks/useShowMore';
import { IconCard, IconSearch } from '../../../../shared/components/icons/index';
import EmptyState from '../../../../shared/components/feedback/EmptyState';
import LoadMoreButton from '../../../../shared/components/lists/LoadMoreButton';
import Select from '../../../../shared/ui/dropdown/Select';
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
  invoicesPending,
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

  // Como na conta corrente: o resultado anterior fica na tela ate o novo chegar.
  const { data: view } = useFetch(
    async (signal) => {
      // A busca vale para todas as faturas, nao so' para a selecionada.
      const searching = !!debouncedSearch;
      const base = {
        key: [invoice?.id, debouncedSearch, categoryFilter, planFilter].join('|'),
        searching,
        filtering: !!(searching || categoryFilter || planFilter),
      };

      if (searching) {
        const result = await transactionsApi.listAll(
          {
            account_id: accountId,
            search: debouncedSearch,
            category_id: categoryFilter || undefined,
            is_installment: planFilter ? planFilter === 'installment' : undefined,
          },
          signal
        );
        return { ...base, items: result.transactions, total: result.sum_expense - result.sum_income };
      }

      // Sem a lista de faturas ainda nao da' para dizer que esta' vazia.
      if (!invoice && invoicesPending) return null;
      const data = invoice ? await creditCardsApi.invoice(cardId, invoice.id, signal) : null;
      // A fatura vem inteira (e sem ordem definida), entao os filtros e a
      // ordenacao do mais recente para o mais antigo sao aplicados aqui mesmo.
      const items = (data?.invoice.transactions || [])
        .filter(
          (t) =>
            (!categoryFilter || t.category_id === categoryFilter) &&
            (!planFilter || (planFilter === 'installment') === !!t.installment_plan_id)
        )
        .sort((a, b) => b.date.localeCompare(a.date));
      const total = items.reduce((sum, t) => sum + (t.type === 'expense' ? t.amount : -t.amount), 0);
      return { ...base, items, total };
    },
    [accountId, cardId, invoice?.id, invoicesPending, debouncedSearch, categoryFilter, planFilter, refreshKey],
    { cacheKey: 'bank.card' }
  );

  // A fatura aparece inteira; so' a busca, que junta todas, mostra aos poucos.
  const [visible, showMore] = useShowMore(view?.key, PAGE_SIZE);
  const shown = view?.searching ? view.items.slice(0, visible) : view?.items || [];

  const categoryOptions = [
    { value: '', label: 'Todas as categorias' },
    ...categories.map((c) => ({ value: c.id, label: c.name })),
  ];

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

      {!view ? null : view.items.length === 0 ? (
        <div className="empty-card">
          <EmptyState
            icon={view.filtering ? IconSearch : IconCard}
            title="Nenhuma compra encontrada"
            subtitle={view.filtering ? 'Tente outra busca ou ajuste os filtros.' : 'As compras da fatura deste mês aparecem aqui.'}
          />
        </div>
      ) : (
        <div className="card">
          <h3>
            {view.items.length} compras
            <span className="bank-head-extra">
              {' '}
              {view.searching ? 'em todas as faturas' : 'na fatura'} · <span style={{ color: 'var(--brick)' }}>{fmt(view.total, currency)}</span>
            </span>
          </h3>
          {shown.map((tx) => (
            <TransactionRow
              key={tx.id}
              transaction={tx}
              currency={currency}
              showYear={view.searching}
              onEdit={() => onEdit(tx)}
            />
          ))}
          <LoadMoreButton shown={shown.length} total={view.items.length} onClick={showMore} />
        </div>
      )}
    </>
  );
}
