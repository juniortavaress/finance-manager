// Abas "todas as contas correntes" e "todos os cartões" da página Contas & Bancos.
// Usado por: pages/accounts-and-banks/Accounts.jsx

import { useMemo, useState } from 'react';
import { creditCardsApi, transactionsApi } from '../../../api/resources';
import { useFetch } from '../../../shared/hooks/useFetch';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { fmt } from '../../../shared/utils/format';
import { monthRange } from '../../../shared/utils/date';
import EmptyState from '../../../shared/components/feedback/EmptyState';
import LoadMoreButton from '../../../shared/components/lists/LoadMoreButton';
import Select from '../../../shared/ui/dropdown/Select';
import { IconCard, IconSearch, IconSwap } from '../../../shared/components/icons/index';
import FilterBar from './bank-detail/FilterBar';
import TransactionRow from './bank-detail/TransactionRow';
import { useShowMore } from '../hooks/useShowMore';

const PAGE_SIZE = 30;
const PLAN_OPTIONS = [
  { value: '', label: 'À vista e parceladas' },
  { value: 'single', label: 'Só à vista' },
  { value: 'installment', label: 'Só parceladas' },
];

// Lookup do banco e da moeda de cada lancamento: a lista junta varios bancos.
function useLookups(accounts, banks) {
  return useMemo(() => {
    const accountById = Object.fromEntries(accounts.map((a) => [a.id, a]));
    const bankById = Object.fromEntries(banks.map((b) => [b.id, b]));
    return {
      currencyOf: (tx) => accountById[tx.account_id]?.currency || tx.account?.currency,
      bankOf: (tx) => bankById[accountById[tx.account_id]?.bank_id],
    };
  }, [accounts, banks]);
}

/** Lancamentos de todas as contas correntes do mes; o banco aparece no icone de cada um. */
export function AllCheckingTab({ accounts, banks, month, toolsSlot, search, onSearch, refreshKey, onEdit }) {
  const debouncedSearch = useDebouncedValue(search.trim(), 400);
  const { currencyOf, bankOf } = useLookups(accounts, banks);

  const { data: view } = useFetch(
    async (signal) => {
      // A busca vale para todo o historico, nao so' para o mes selecionado.
      const searching = !!debouncedSearch;
      const { from, to } = searching ? {} : monthRange(month);
      const result = await transactionsApi.listAll(
        {
          account_type: 'checking',
          status: 'confirmed',
          search: debouncedSearch || undefined,
          date_from: from,
          date_to: to,
        },
        signal
      );
      return { ...result, searching, key: [month, debouncedSearch].join('|') };
    },
    [month, debouncedSearch, refreshKey],
    { cacheKey: 'accounts.all-checking' }
  );

  const [visible, showMore] = useShowMore(view?.key, PAGE_SIZE);

  return (
    <>
      <FilterBar slot={toolsSlot} search={search} onSearch={onSearch} placeholder="Buscar por descrição..." />

      {!view ? null : view.total === 0 ? (
        <div className="empty-card">
          <EmptyState
            icon={view.searching ? IconSearch : IconSwap}
            title="Nenhuma transação encontrada"
            subtitle={view.searching ? 'Tente outra busca.' : 'Os lançamentos deste mês aparecem aqui.'}
          />
        </div>
      ) : (
        <div className="card">
          <h3>{view.total} transações</h3>
          {view.transactions.slice(0, visible).map((tx) => (
            <TransactionRow
              key={tx.id}
              transaction={tx}
              currency={currencyOf(tx)}
              bank={bankOf(tx)}
              showYear={view.searching}
              onEdit={() => onEdit(tx)}
            />
          ))}
          <LoadMoreButton shown={Math.min(visible, view.transactions.length)} total={view.transactions.length} onClick={showMore} />
        </div>
      )}
    </>
  );
}

/**
 * Compras de todos os cartoes: as da fatura do mes de cada um (`rows`, uma por
 * cartao, ja com a fatura escolhida) ou, na busca, as de todas as faturas.
 */
export function AllCardsTab({ rows, accounts, banks, categories, invoicesPending, toolsSlot, search, onSearch, refreshKey, onEdit }) {
  const debouncedSearch = useDebouncedValue(search.trim(), 400);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [planFilter, setPlanFilter] = useState('');
  const { currencyOf, bankOf } = useLookups(accounts, banks);
  const invoiceKey = rows.map((r) => r.invoice?.id || '-').join(',');

  const { data: view } = useFetch(
    async (signal) => {
      const searching = !!debouncedSearch;
      const base = {
        key: [invoiceKey, debouncedSearch, categoryFilter, planFilter].join('|'),
        searching,
        filtering: !!(searching || categoryFilter || planFilter),
      };

      let items;
      if (searching) {
        const result = await transactionsApi.listAll(
          {
            account_type: 'credit_card',
            search: debouncedSearch,
            category_id: categoryFilter || undefined,
            is_installment: planFilter ? planFilter === 'installment' : undefined,
          },
          signal
        );
        items = result.transactions;
      } else {
        // Sem a lista de faturas ainda nao da' para dizer que esta' vazia.
        if (invoicesPending) return null;
        const details = await Promise.all(
          rows.filter((r) => r.invoice).map((r) => creditCardsApi.invoice(r.account.credit_card.id, r.invoice.id, signal))
        );
        items = details
          .flatMap((d) => d.invoice.transactions)
          .filter(
            (t) =>
              (!categoryFilter || t.category_id === categoryFilter) &&
              (!planFilter || (planFilter === 'installment') === !!t.installment_plan_id)
          )
          .sort((a, b) => b.date.localeCompare(a.date));
      }

      // Total por moeda: sem conversao, cada cartao soma na sua.
      const totals = new Map();
      items.forEach((t) => {
        const currency = currencyOf(t);
        totals.set(currency, (totals.get(currency) || 0) + (t.type === 'expense' ? t.amount : -t.amount));
      });
      return { ...base, items, totals: [...totals] };
    },
    [invoiceKey, invoicesPending, debouncedSearch, categoryFilter, planFilter, refreshKey],
    { cacheKey: 'accounts.all-cards' }
  );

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
            subtitle={view.filtering ? 'Tente outra busca ou ajuste os filtros.' : 'As compras das faturas deste mês aparecem aqui.'}
          />
        </div>
      ) : (
        <div className="card">
          <h3>
            {view.items.length} compras {view.searching ? 'em todas as faturas' : 'nas faturas'}
            <span className="bank-head-extra">
              {' '}
              · <span style={{ color: 'var(--brick)' }}>{view.totals.map(([currency, value]) => fmt(value, currency)).join(' · ')}</span>
            </span>
          </h3>
          {shown.map((tx) => (
            <TransactionRow
              key={tx.id}
              transaction={tx}
              currency={currencyOf(tx)}
              bank={bankOf(tx)}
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
