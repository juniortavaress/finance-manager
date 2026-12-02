import { useMemo } from 'react';
import { transactionsApi } from '../../../api/resources';
import { useFetch } from '../../../hooks/useFetch';
import { useDebouncedValue } from '../../../hooks/useDebouncedValue';
import { fmt, monthLabel } from '../../../utils/format';
import { localIsoDate, monthRange } from '../../../utils/date';
import BankLogo from '../../../components/BankLogo';
import EmptyState from '../../../components/EmptyState';
import LoadMoreButton from '../../../components/LoadMoreButton';
import { IconCard, IconSearch, IconSwap, IconTrendUp } from '../../../components/icons';
import FilterBar from '../../BankDetail/components/FilterBar';
import TransactionRow from '../../BankDetail/components/TransactionRow';
import { useShowMore } from '../../BankDetail/utils/useShowMore';

const PAGE_SIZE = 30;

function BankTag({ bank }) {
  if (!bank) return null;
  return (
    <span className="acct-bank-tag">
      <BankLogo bank={bank} size={16} className="acct-logo" />
      {bank.name}
    </span>
  );
}

/** Lancamentos de todas as contas correntes do mes, cada um com o banco de origem. */
export function AllCheckingTab({ accounts, banks, month, toolsSlot, search, onSearch, refreshKey, onEdit }) {
  const debouncedSearch = useDebouncedValue(search.trim(), 400);
  const accountById = useMemo(() => Object.fromEntries(accounts.map((a) => [a.id, a])), [accounts]);
  const bankById = useMemo(() => Object.fromEntries(banks.map((b) => [b.id, b])), [banks]);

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
          {view.transactions.slice(0, visible).map((tx) => {
            const account = accountById[tx.account_id];
            return (
              <TransactionRow
                key={tx.id}
                transaction={tx}
                currency={account?.currency || tx.account?.currency}
                bankTag={<BankTag bank={bankById[account?.bank_id]} />}
                showYear={view.searching}
                onEdit={() => onEdit(tx)}
              />
            );
          })}
          <LoadMoreButton shown={Math.min(visible, view.transactions.length)} total={view.transactions.length} onClick={showMore} />
        </div>
      )}
    </>
  );
}

function SummaryRow({ bank, icon: Icon, title, meta, value, onClick }) {
  return (
    <div className="tx-row tx-row-clickable" role="button" tabIndex={0} onClick={onClick} onKeyDown={(e) => e.key === 'Enter' && onClick()}>
      <div className="tx-left">
        <BankLogo bank={bank} size={34} className="acct-logo acct-row-logo" />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="tx-desc-line">
            <div className="tx-desc">{bank.name}</div>
          </div>
          <div className="tx-meta">
            <Icon className="acct-row-icon" /> {title} · {meta}
          </div>
        </div>
      </div>
      <div className="tx-right">
        <div className="tx-val num">{value}</div>
      </div>
    </div>
  );
}

/** Uma linha por cartao, com a fatura do mes (ou a que pede atencao). */
export function AllCardsTab({ rows, onOpenBank }) {
  const today = localIsoDate();
  if (rows.length === 0) {
    return (
      <div className="empty-card">
        <EmptyState icon={IconCard} title="Nenhum cartão cadastrado" subtitle="As faturas dos seus cartões aparecem aqui." />
      </div>
    );
  }
  return (
    <div className="card">
      <h3>{rows.length} cartões</h3>
      {rows.map(({ account, bank, invoice }) => {
        let meta = 'sem fatura neste mês';
        if (invoice) {
          const label = `${monthLabel(Number(invoice.reference_month.slice(5, 7)))} ${invoice.reference_month.slice(0, 4)}`;
          const state =
            invoice.status === 'paid'
              ? 'paga'
              : invoice.outstanding_amount <= 0
              ? 'quitada'
              : invoice.due_date < today
              ? 'vencida'
              : `vence ${invoice.due_date.slice(8, 10)}/${invoice.due_date.slice(5, 7)}`;
          meta = `fatura ${label} · ${state}`;
        }
        return (
          <SummaryRow
            key={account.id}
            bank={bank}
            icon={IconCard}
            title="Cartão"
            meta={meta}
            value={fmt(invoice?.total_amount || 0, account.currency)}
            onClick={() => onOpenBank(bank.id, 'cartao')}
          />
        );
      })}
    </div>
  );
}

/** Uma linha por conta de investimento, com o total investido e o saldo em caixa. */
export function AllInvestmentsTab({ rows, onOpenBank }) {
  if (rows.length === 0) {
    return (
      <div className="empty-card">
        <EmptyState icon={IconTrendUp} title="Nenhum investimento" subtitle="As contas de investimento aparecem aqui." />
      </div>
    );
  }
  return (
    <div className="card">
      <h3>{rows.length} contas de investimento</h3>
      {rows.map(({ account, bank, total }) => (
        <SummaryRow
          key={account.id}
          bank={bank}
          icon={IconTrendUp}
          title="Investimentos"
          meta={`${fmt(account.balance, account.currency)} em caixa para investir`}
          value={fmt(total, account.currency)}
          onClick={() => onOpenBank(bank.id, 'inv')}
        />
      ))}
    </div>
  );
}
