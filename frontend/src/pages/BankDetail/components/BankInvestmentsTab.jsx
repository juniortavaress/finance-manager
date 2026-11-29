import { useEffect, useState } from 'react';
import { transactionsApi } from '../../../api/resources';
import { useFetch } from '../../../hooks/useFetch';
import { useDebouncedValue } from '../../../hooks/useDebouncedValue';
import { useBanks } from '../../../hooks/resources/useBanks';
import { useAccounts } from '../../../hooks/resources/useAccounts';
import { monthRange } from '../../../utils/date';
import { IconSearch, IconSwap } from '../../../components/icons';
import EmptyState from '../../../components/EmptyState';
import LoadMoreButton from '../../../components/LoadMoreButton';
import Select from '../../../components/Select';
import FilterBar from './FilterBar';
import TransactionRow from './TransactionRow';

const PAGE_SIZE = 15;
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
export default function BankInvestmentsTab({ account, month, toolsSlot, search, onSearch, refreshKey, onEdit }) {
  const { banks } = useBanks();
  const { accounts } = useAccounts();
  const debouncedSearch = useDebouncedValue(search.trim(), 400);
  // A busca vale para todo o historico, nao so' para o mes selecionado.
  const searching = !!debouncedSearch;
  const { from: dateFrom, to: dateTo } = searching ? {} : monthRange(month);
  const [movement, setMovement] = useState('');
  const [page, setPage] = useState(1);
  const [accumulated, setAccumulated] = useState([]);

  useEffect(() => {
    setPage(1);
    setAccumulated([]);
  }, [account.id, debouncedSearch, movement, dateFrom, dateTo, refreshKey]);

  const { data, loading } = useFetch(
    (signal) =>
      transactionsApi.list(
        {
          account_id: account.id,
          status: 'confirmed',
          search: debouncedSearch || undefined,
          movement: movement || undefined,
          date_from: dateFrom,
          date_to: dateTo,
          page,
          page_size: PAGE_SIZE,
        },
        signal
      ),
    [account.id, debouncedSearch, movement, dateFrom, dateTo, page, refreshKey]
  );

  useEffect(() => {
    if (!data) return;
    setAccumulated((prev) => (page === 1 ? data.transactions : [...prev, ...data.transactions]));
  }, [data, page]);

  const filtering = !!(debouncedSearch || movement);
  const empty = !loading && data?.total === 0;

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

      {empty ? (
        <div className="empty-card">
          {filtering ? (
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
      ) : loading && accumulated.length === 0 ? null : (
        <div className="card">
          <h3>Movimentações · {data?.total || 0}</h3>
          {accumulated.map((tx) => (
            <TransactionRow
              key={tx.id}
              transaction={tx}
              currency={account.currency}
              showYear={searching}
              {...rowProps(tx)}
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
    </>
  );
}
