import { useEffect, useState } from 'react';
import { transactionsApi } from '../../../api/resources';
import { useFetch } from '../../../hooks/useFetch';
import { useBanks } from '../../../hooks/resources/useBanks';
import { useAccounts } from '../../../hooks/resources/useAccounts';
import { IconSearch, IconSwap } from '../../../components/icons';
import EmptyState from '../../../components/EmptyState';
import LoadMoreButton from '../../../components/LoadMoreButton';
import Select from '../../../components/Select';
import Skeleton from '../../../components/Skeleton';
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
 * Todas as movimentacoes da conta de investimento: aportes, transferencias,
 * compras, vendas e proventos. So' aportes e transferencias sao editados por
 * aqui; os demais sao de consulta (mudam nas telas proprias, que mantem a
 * posicao e o historico de proventos coerentes).
 */
export default function BankInvestmentsTab({ account, refreshKey, onEdit }) {
  const { banks } = useBanks();
  const { accounts } = useAccounts();
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [movement, setMovement] = useState('');
  const [page, setPage] = useState(1);
  const [accumulated, setAccumulated] = useState([]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 400);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    setPage(1);
    setAccumulated([]);
  }, [account.id, debouncedSearch, movement, refreshKey]);

  const { data, loading } = useFetch(
    (signal) =>
      transactionsApi.list(
        {
          account_id: account.id,
          status: 'confirmed',
          search: debouncedSearch || undefined,
          movement: movement || undefined,
          page,
          page_size: PAGE_SIZE,
        },
        signal
      ),
    [account.id, debouncedSearch, movement, page, refreshKey]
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
      <FilterBar search={search} onSearch={setSearch} placeholder="Buscar movimentação..." active={!!movement}>
        <Select compact label="Tipo de movimentação" value={movement} onChange={setMovement} options={MOVEMENT_OPTIONS} />
      </FilterBar>

      <div className="card">
        {empty ? (
          <div className="empty-card">
            {filtering ? (
              <EmptyState icon={IconSearch} title="Nenhuma movimentação encontrada" />
            ) : (
              <EmptyState icon={IconSwap} title="Nenhuma movimentação ainda" />
            )}
          </div>
        ) : (
          <>
            {loading && accumulated.length === 0 ? (
              <Skeleton width={260} height={16} style={{ marginBottom: 8 }} />
            ) : (
              <h3>Movimentações · {data?.total || 0}</h3>
            )}
            {accumulated.map((tx) => (
              <TransactionRow key={tx.id} transaction={tx} currency={account.currency} {...rowProps(tx)} />
            ))}
            <LoadMoreButton
              shown={accumulated.length}
              total={data?.total || 0}
              loading={loading}
              onClick={() => setPage((p) => p + 1)}
            />
          </>
        )}
      </div>
    </>
  );
}
