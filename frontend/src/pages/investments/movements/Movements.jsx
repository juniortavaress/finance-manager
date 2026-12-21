// Página Movimentações (/investimentos/movimentacoes): compras e vendas de ativos por período, com gráfico e histórico.
// Usado por:
//   - app/App.jsx
//   - app/pages.test.jsx

import { useCallback, useMemo, useState } from 'react';
import { investmentsApi, quotesApi } from '../../../api/resources';
import { useFetch } from '../../../shared/hooks/useFetch';
import { useBanks } from '../../../shared/hooks/resources/useBanks';
import { useAccounts } from '../../../shared/hooks/resources/useAccounts';
import { investmentAccounts as filterInvestment } from '../../../shared/utils/accounts';
import { fmt, monthLabel, monthLabelFull } from '../../../shared/utils/format';
import { valuesHidden } from '../../../shared/utils/privacy';
import { isValueBasedFixedIncome } from '../../../shared/utils/fixedIncome';
import { IconCalendar, IconSearch, IconSwap } from '../../../shared/components/icons/index';
import BankLogo from '../../../shared/components/banks/BankLogo';
import BankStrip from '../../../shared/components/banks/BankStrip';
import ColumnChart from '../../../shared/components/charts/ColumnChart';
import { CHART_COLORS } from '../../../shared/components/charts/theme';
import Skeleton from '../../../shared/components/feedback/Skeleton';
import EmptyState from '../../../shared/components/feedback/EmptyState';
import Dropdown from '../../../shared/ui/dropdown/Dropdown';
import TradeAssetModal from '../../../shared/ui/modals/investments/TradeAssetModal';
import ConfirmDeleteModal from '../../../shared/ui/modals/shared/ConfirmDeleteModal';
import MovementsHistory from './components/MovementsHistory';
import { buildPeriods, chartMonths } from './utils/periods';

const EMPTY = [];
const KIND_TABS = [
  ['', 'Tudo'],
  ['buy', 'Compras'],
  ['sell', 'Vendas'],
];

// Total de compras do mes em cima da coluna ("3,6 mil"); o valor exato fica na dica.
function boughtLabel({ parts }) {
  const bought = parts[0].value;
  if (!bought) return '';
  if (valuesHidden()) return '••';
  return bought >= 1000 ? `${(bought / 1000).toFixed(1).replace('.', ',')} mil` : String(Math.round(bought));
}

export default function Movements() {
  const { banks, reload: reloadBanks } = useBanks();
  const { accounts, reload: reloadAccounts } = useAccounts();
  const investmentAccounts = useMemo(() => filterInvestment(accounts), [accounts]);

  // Uma unica chamada traz todo o historico (com o lucro de cada venda):
  // alimenta os cartoes, o grafico e a lista, filtrados aqui.
  const { data, initialLoading, reload: reloadMovements } = useFetch(
    (signal) => investmentsApi.listAssetTransactions({ limit: 100000 }, signal),
    [],
    { cacheKey: 'investments.movements' }
  );
  const { data: quotesData } = useFetch(() => quotesApi.list(), [], { cacheKey: 'quotes' });
  const rateOf = useMemo(
    () => Object.fromEntries((quotesData?.quotes || []).map((q) => [q.currency, q.brl_rate])),
    [quotesData]
  );

  const [bankId, setBankId] = useState(null);
  const [periodKey, setPeriodKey] = useState('year');
  const [kind, setKind] = useState('');
  const [month, setMonth] = useState('');
  const [search, setSearch] = useState('');

  const brokers = useMemo(() => {
    const ids = new Set(investmentAccounts.map((a) => a.bank_id));
    return banks.filter((b) => ids.has(b.id));
  }, [banks, investmentAccounts]);
  const broker = brokers.find((b) => b.id === bankId) || null;
  const currency = broker ? investmentAccounts.find((a) => a.bank_id === broker.id)?.currency || 'BRL' : 'BRL';
  const money = (value) => fmt(value, currency);

  const today = new Date();
  const periods = buildPeriods(today);
  const period = periods.find((p) => p.key === periodKey);

  // Cada operacao com a corretora e a moeda dela; no consolidado, os totais
  // somam em reais pela cotacao atual.
  const items = useMemo(() => {
    const accountByIa = new Map(investmentAccounts.map((a) => [a.investment_account?.id, a]));
    const bankById = new Map(banks.map((b) => [b.id, b]));
    return (data?.asset_transactions || EMPTY)
      .filter((tx) => tx.id)
      .map((tx) => {
        const account = accountByIa.get(tx.asset.investment_account_id);
        const bank = account ? bankById.get(account.bank_id) : null;
        const cur = account?.currency || 'BRL';
        return {
          tx,
          type: tx.type,
          currency: cur,
          bankId: bank?.id,
          bankName: bank?.name || '',
          bankColor: bank?.color_hex || '#8B9A97',
          valueBased: isValueBasedFixedIncome(tx.asset),
        };
      })
      .filter((item) => !broker || item.bankId === broker.id);
  }, [data, investmentAccounts, banks, broker]);

  const valueOf = useCallback(
    (item, amount) => (broker || item.currency === 'BRL' || !rateOf[item.currency] ? amount : amount * rateOf[item.currency]),
    [broker, rateOf]
  );
  const sum = (list, pick = (i) => i.tx.total_amount) => list.reduce((s, i) => s + valueOf(i, pick(i)), 0);

  // ---------- cartoes do periodo
  const inPeriod = items.filter((i) => period.contains(i.tx.date));
  const buys = inPeriod.filter((i) => i.type === 'buy');
  const sells = inPeriod.filter((i) => i.type === 'sell');
  const net = sum(buys) - sum(sells);
  const realized = sum(sells, (i) => i.tx.realized?.net_profit || 0);
  const cards = [
    { label: `Investido ${period.suffix}`, value: money(net), stripe: '#0F5C5C', detail: 'compras menos vendas' },
    { label: `Comprado ${period.suffix}`, value: money(sum(buys)), stripe: '#3D7A8C', detail: `${buys.length} ${buys.length === 1 ? 'compra' : 'compras'}` },
    {
      label: `Vendido ${period.suffix}`,
      value: money(sum(sells)),
      stripe: '#A6432C',
      detail: sells.length ? `${sells.length} ${sells.length === 1 ? 'venda' : 'vendas'}` : 'nenhuma venda',
    },
    {
      label: 'Lucro nas vendas',
      value: `${realized >= 0 ? '+' : '−'}${money(Math.abs(realized))}`,
      stripe: '#C0912F',
      detail: period.suffix,
    },
  ];

  // ---------- grafico
  const months = chartMonths(period, items.map((i) => i.tx.date), today);
  const many = months.length > 24;
  const columns = months.map((m) => {
    const ofMonth = items.filter((i) => i.tx.date.startsWith(m.key));
    const bought = sum(ofMonth.filter((i) => i.type === 'buy'));
    const sold = sum(ofMonth.filter((i) => i.type === 'sell'));
    const name = `${monthLabelFull(m.month)} ${m.year}`;
    return {
      key: m.key,
      label: `${monthLabel(m.month).toLowerCase()}${(!period.chartYears && m.month === 1) || (many && m.month === 1) ? `/${String(m.year).slice(2)}` : ''}`,
      title: `${name}\nComprou\t${money(bought)}${sold ? `\nVendeu\t${money(sold)}` : ''}`,
      total: bought + sold,
      parts: [
        { id: 'buy', color: CHART_COLORS.teal, value: bought },
        { id: 'sell', color: CHART_COLORS.brick, value: sold },
      ],
    };
  });
  const activeMonths = month ? [month] : period.monthly ? [period.monthly] : [];

  function pickMonth(key) {
    // Num periodo de um mes so', clicar em outro mes passa para o ano inteiro com ele filtrado.
    if (period.monthly) {
      setPeriodKey(Number(key.slice(0, 4)) === today.getFullYear() ? 'year' : 'lastYear');
      setMonth(key === period.monthly ? '' : key);
      return;
    }
    setMonth((current) => (current === key ? '' : key));
  }

  // ---------- historico
  const term = search.trim().toLowerCase();
  const history = inPeriod.filter(
    (i) =>
      (!kind || i.type === kind) &&
      (!month || i.tx.date.startsWith(month)) &&
      (!term || `${i.tx.asset.code || ''} ${i.tx.asset.name || ''}`.toLowerCase().includes(term))
  );
  const kindCount = (k) => inPeriod.filter((i) => (!k || i.type === k) && (!month || i.tx.date.startsWith(month))).length;

  // ---------- editar / excluir
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const accountOf = (asset) => investmentAccounts.find((a) => a.investment_account?.id === asset.investment_account_id) || null;

  function reload() {
    reloadMovements();
    reloadBanks();
    reloadAccounts();
  }

  async function confirmDelete() {
    await investmentsApi.removeAssetTransaction(deleting.id);
    setDeleting(null);
    reload();
  }

  const periodSelect = (
    <Dropdown
      className="iv-period-select"
      value={periodKey}
      aria-label="Período"
      onChange={(e) => {
        setPeriodKey(e.target.value);
        setMonth('');
      }}
    >
      {periods.map((p) => (
        <option key={p.key} value={p.key}>
          {p.label}
        </option>
      ))}
    </Dropdown>
  );

  return (
    <div className="screen active">
      <div className="acct-topbar">
        <div className="bank-title">
          {broker ? (
            <BankLogo bank={broker} size={56} />
          ) : (
            <div className="bank-logo acct-all-logo" style={{ width: 56, height: 56 }}>
              <IconSwap />
            </div>
          )}
          <div>
            <h1>{broker ? broker.name : 'Movimentações'}</h1>
            <p className="page-sub">{broker ? `Compras e vendas ${period.suffix}` : 'Tudo o que você comprou e vendeu.'}</p>
          </div>
        </div>
        <div className="acct-side">
          {brokers.length > 1 && (
            <BankStrip banks={brokers} selectedId={broker?.id} onSelect={setBankId} allLabel="Todas as corretoras" AllIcon={IconSwap} />
          )}
          <div className="iv-period">
            <IconCalendar aria-hidden="true" />
            {periodSelect}
          </div>
        </div>
      </div>

      <div className="grid grid-4" style={{ marginBottom: 20 }}>
        {cards.map((c) => (
          <div className="card stat-card" key={c.label} style={{ '--stripe': c.stripe }}>
            <div className="label">{c.label}</div>
            {initialLoading ? (
              <Skeleton width={120} height={24} />
            ) : (
              <>
                <div className="value num">{c.value}</div>
                <div className="delta">{c.detail}</div>
              </>
            )}
          </div>
        ))}
      </div>

      <section className="card dv-card" style={{ marginBottom: 20 }}>
        <div className="dv-head">
          <h2 className="dv-title">
            Compras e vendas {period.chartYears ? `em ${period.chartYears[0]}` : 'desde o início'}
          </h2>
          <div className="iv-legend iv-legend-head">
            <span><i style={{ background: CHART_COLORS.teal }} />Compras</span>
            <span><i style={{ background: CHART_COLORS.brick }} />Vendas</span>
          </div>
        </div>
        <div className="dv-chart">
          {initialLoading ? (
            <Skeleton width="100%" height={250} radius={8} />
          ) : months.length === 0 ? (
            <EmptyState icon={IconSwap} title="Nenhuma compra ou venda ainda" subtitle="Registre uma compra pelo botão +." />
          ) : (
            <ColumnChart
              periods={columns}
              mode="grouped"
              activeKeys={activeMonths}
              onBarClick={pickMonth}
              totalLabel={many ? () => '' : boughtLabel}
              minColumn={many ? 26 : 50}
            />
          )}
        </div>
      </section>

      <div className="bank-tabs iv-tabs">
        {KIND_TABS.map(([key, label]) => (
          <button type="button" key={key || 'all'} className={`bank-tab${kind === key ? ' active' : ''}`} onClick={() => setKind(key)}>
            {label}
            <span className="bank-tab-count num">{kindCount(key)}</span>
          </button>
        ))}
        {month && (
          <button type="button" className="iv-chip" onClick={() => setMonth('')} title="Tirar o filtro do mês">
            {monthLabelFull(Number(month.slice(5)))} {month.slice(0, 4)} ✕
          </button>
        )}
        <div className="bank-tools">
          <div className="bank-search">
            <label>
              <IconSearch aria-hidden="true" />
              <input type="text" placeholder="Buscar ativo" aria-label="Buscar ativo" value={search} onChange={(e) => setSearch(e.target.value)} />
            </label>
          </div>
        </div>
      </div>

      <div className="card iv-table-card">
        <MovementsHistory
          key={`${periodKey}-${kind}-${month}-${broker?.id || ''}`}
          items={history}
          loading={initialLoading}
          onEdit={setEditing}
          onDelete={setDeleting}
        />
      </div>

      <TradeAssetModal
        open={!!editing}
        asset={editing?.asset}
        trade={editing}
        accountBalance={editing ? accountOf(editing.asset)?.balance ?? null : null}
        accountCurrency={editing ? accountOf(editing.asset)?.currency || 'BRL' : undefined}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          reload();
        }}
        onDelete={() => {
          setDeleting(editing);
          setEditing(null);
        }}
      />

      <ConfirmDeleteModal
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={confirmDelete}
        title={deleting?.type === 'sell' ? 'Excluir venda' : 'Excluir compra'}
        message="Tem certeza que deseja excluir esta operação? Isso vai reverter o saldo da conta e recalcular a posição do ativo. Esta ação não pode ser desfeita."
      />
    </div>
  );
}

