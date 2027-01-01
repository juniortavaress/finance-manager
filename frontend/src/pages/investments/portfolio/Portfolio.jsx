// Página Carteira (/investimentos): patrimônio, lucro, evolução x CDI, onde está o dinheiro e a tabela de ativos.
// Usado por:
//   - app/App.jsx
//   - app/pages.test.jsx

import { useCallback, useMemo, useRef, useState } from 'react';
import { investmentsApi, quotesApi } from '../../../api/resources';
import { useFetch } from '../../../shared/hooks/useFetch';
import { useBanks } from '../../../shared/hooks/resources/useBanks';
import { useAccounts } from '../../../shared/hooks/resources/useAccounts';
import { investmentAccounts as filterInvestment } from '../../../shared/utils/accounts';
import { fmt, fmtDateFull, monthLabelFull } from '../../../shared/utils/format';
import { maskToNumber, numberToMasked } from '../../../shared/utils/currency';
import { isValueBasedFixedIncome } from '../../../shared/utils/fixedIncome';
import { formatPercent } from '../../../shared/utils/dividends';
import { assetTypeLabel, portfolioGroup } from '../../../shared/utils/investments/assetTypes';
import { useToast } from '../../../shared/ui/toast/ToastContext';
import { IconSearch, IconWallet } from '../../../shared/components/icons/index';
import BankLogo from '../../../shared/components/banks/BankLogo';
import BankStrip from '../../../shared/components/banks/BankStrip';
import Skeleton from '../../../shared/components/feedback/Skeleton';
import EmptyState from '../../../shared/components/feedback/EmptyState';
import AssetDetailModal from '../../../shared/ui/modals/investments/AssetDetailModal';
import NewAssetModal from '../../../shared/ui/modals/investments/NewAssetModal';
import TradeAssetModal from '../../../shared/ui/modals/investments/TradeAssetModal';
import EvolutionCard from './components/EvolutionCard';
import AllocationCard from './components/AllocationCard';
import AssetsTable from './components/AssetsTable';
import { deriveBankSummary, withManualPrice } from './utils/investmentSummary';
import { EVOLUTION_PERIODS, equityOf, returnsSeries } from './utils/portfolioReturns';
import AnimatedNumber from '../../../shared/components/charts/AnimatedNumber';

const EMPTY = [];

const FIXED_INCOME_TYPE_LABELS = { pos_fixado: 'Pós-fixado', pre_fixado: 'Pré-fixado', ipca: 'IPCA+' };

// Linha de baixo de um ativo: corretora e quantidade, ou o titulo de renda fixa.
function assetSubtitle(asset, bankName) {
  const parts = [bankName];
  if (asset.type === 'renda_fixa') {
    if (asset.fixed_income_type) parts.push(FIXED_INCOME_TYPE_LABELS[asset.fixed_income_type] || asset.fixed_income_type);
    if (asset.fixed_income_rate_pct != null) parts.push(`${asset.fixed_income_rate_pct}%${asset.fixed_income_indexer ? ` ${asset.fixed_income_indexer}` : ''}`);
    if (asset.maturity_date) parts.push(`vence ${fmtDateFull(asset.maturity_date)}`);
    if (!isValueBasedFixedIncome(asset) && asset.position.quantity > 0) parts.push(`${asset.position.quantity.toLocaleString('pt-BR')} un.`);
  } else if (asset.position.quantity > 0) {
    const unit = asset.type === 'fii' ? 'cotas' : asset.type === 'acoes' ? 'ações' : asset.type === 'cripto' ? asset.code : 'un.';
    parts.push(`${asset.position.quantity.toLocaleString('pt-BR')} ${unit}`);
  }
  return parts.filter(Boolean).join(' · ');
}

function autoPriceTip(asset) {
  if (isValueBasedFixedIncome(asset)) return 'Calculado automaticamente pela taxa';
  if (asset.type === 'acoes' || asset.type === 'fii') return 'Atualizado pela cotação do Yahoo Finance';
  return 'Atualizado pela cotação de mercado';
}

const SORT_VALUE = {
  name: (r) => r.code.toLowerCase(),
  avg: (r) => (r.avgPrice == null ? -Infinity : r.avgPriceBrl),
  sell: (r) => (r.sellPrice == null ? -Infinity : r.sellPriceBrl),
  invested: (r) => r.investedBrl,
  current: (r) => r.currentBrl,
  dividends: (r) => r.dividendsBrl,
  profit: (r) => r.profitBrl,
  pct: (r) => (r.pct == null ? -Infinity : r.pct),
};

export default function Portfolio() {
  const { banks, reload: reloadBanks } = useBanks();
  const { accounts, reload: reloadAccounts } = useAccounts();
  const { showSuccess, showError } = useToast();
  const investmentAccounts = useMemo(() => filterInvestment(accounts), [accounts]);
  const [bankId, setBankId] = useState(null);

  const { data: summaryAll, setData: setSummaryAll, loading: summaryLoading } = useFetch(
    (signal) => investmentsApi.summary(undefined, signal),
    [],
    { cacheKey: 'investments.summary' }
  );
  const { data: assetsData, setData: setAssetsData, initialLoading: assetsLoading, reload: reloadAssets } = useFetch(
    (signal) => investmentsApi.listAssets(false, signal),
    [],
    { cacheKey: 'investments.assets' }
  );
  const { data: evolutionData, initialLoading: evolutionLoading, reload: reloadEvolution } = useFetch(
    (signal) => investmentsApi.profitEvolution(bankId, signal),
    [bankId],
    { cacheKey: 'investments.profit' }
  );
  const { data: quotesData } = useFetch(() => quotesApi.list(), [], { cacheKey: 'quotes' });

  // Corretoras com conta de investimento (a faixa do topo).
  const brokers = useMemo(() => {
    const ids = new Set(investmentAccounts.map((a) => a.bank_id));
    return banks.filter((b) => ids.has(b.id));
  }, [banks, investmentAccounts]);
  const broker = brokers.find((b) => b.id === bankId) || null;
  const selectBank = useCallback((id) => setBankId(id), []);

  // Com uma corretora, os valores ficam na moeda dela; no consolidado, tudo em reais.
  const currency = broker ? investmentAccounts.find((a) => a.bank_id === broker.id)?.currency || 'BRL' : 'BRL';
  const money = (value) => fmt(value, currency);
  const summary = useMemo(() => deriveBankSummary(summaryAll, broker?.id), [summaryAll, broker]);
  const rateOf = useMemo(
    () => Object.fromEntries((quotesData?.quotes || []).map((q) => [q.currency, q.brl_rate])),
    [quotesData]
  );
  const toBrl = useCallback((value, cur) => (cur === 'BRL' || !rateOf[cur] ? value : value * rateOf[cur]), [rateOf]);

  // ---------- cartoes
  const activeSummaryAssets = (summary?.assets || EMPTY).filter((a) => a.position.quantity > 0);
  const totalCurrent = activeSummaryAssets.reduce(
    (s, a) => s + (a.position.current_amount != null ? a.position.current_amount : a.position.invested_amount),
    0
  );
  const cash = summary?.total_unallocated || 0;
  const equity = totalCurrent + cash;
  const contributed = summary?.total_invested || 0;
  const profit = equity - contributed;
  const brokersWithCash = (summary?.unallocated_by_bank || EMPTY).filter((b) => b.balance > 0).length;

  // A serie mensal vem de outra chamada (e de um cache no servidor); o mes
  // atual e' refeito com os numeros dos cartoes para os dois nao divergirem.
  const evolution = useMemo(() => {
    const raw = evolutionData?.evolution || EMPTY;
    if (broker || !summaryAll || raw.length === 0) return raw;
    const last = raw[raw.length - 1];
    const now = new Date();
    if (last.year !== now.getFullYear() || last.month !== now.getMonth() + 1) return raw;
    return [...raw.slice(0, -1), { ...last, current: totalCurrent, cash, contributed }];
  }, [evolutionData, broker, summaryAll, totalCurrent, cash, contributed]);

  // Detalhes que dependem da serie mensal (em reais): so' quando a tela esta em reais.
  const now = new Date();
  const monthName = monthLabelFull(now.getMonth() + 1).toLowerCase();
  const inBrl = currency === 'BRL' && evolution.length >= 2;
  const lastPoint = evolution[evolution.length - 1];
  const prevPoint = evolution[evolution.length - 2];
  const yearPeriod = EVOLUTION_PERIODS.find((p) => p.key === 'year');
  const yearSeries = inBrl ? returnsSeries(evolution, yearPeriod.months(evolution, now)) : [];
  const yearReturn = yearSeries[yearSeries.length - 1];
  const signedPct = (v) => `${v >= 0 ? '+' : '−'}${formatPercent(Math.abs(v))}`;

  const cards = [
    {
      label: 'Patrimônio',
      value: <AnimatedNumber value={equity} format={money} />,
      stripe: '#0F5C5C',
      ...(inBrl && {
        detail: `${equityOf(lastPoint) >= equityOf(prevPoint) ? '▲' : '▼'} ${fmt(Math.abs(equityOf(lastPoint) - equityOf(prevPoint)))} em ${monthName}`,
        detailClass: equityOf(lastPoint) >= equityOf(prevPoint) ? 'up' : 'down',
      }),
    },
    {
      label: 'Lucro',
      value: <AnimatedNumber value={profit} format={(v) => `${v >= 0 ? '+' : '−'}${money(Math.abs(v))}`} />,
      stripe: '#C0912F',
      detail: yearReturn
        ? `${signedPct(yearReturn.portfolio)} em ${now.getFullYear()}${yearReturn.cdi != null ? ` · CDI ${signedPct(yearReturn.cdi)}` : ''}`
        : 'patrimônio menos o que você aportou',
      detailClass: yearReturn ? (yearReturn.cdi == null || yearReturn.portfolio >= yearReturn.cdi ? 'up' : 'down') : '',
    },
    {
      label: 'Total aportado',
      value: <AnimatedNumber value={contributed} format={money} />,
      stripe: '#3D7A8C',
      detail: inBrl ? `${lastPoint.contributed >= prevPoint.contributed ? '+' : '−'}${fmt(Math.abs(lastPoint.contributed - prevPoint.contributed))} em ${monthName}` : 'o que saiu do banco para investir',
    },
    {
      label: 'Caixa para investir',
      value: <AnimatedNumber value={cash} format={money} />,
      stripe: '#8B9A97',
      detail: brokersWithCash ? `parado em ${brokersWithCash} ${brokersWithCash === 1 ? 'corretora' : 'corretoras'}` : 'nada parado',
    },
  ];

  // ---------- onde esta o dinheiro
  const allocation = useMemo(() => {
    const map = new Map();
    activeSummaryAssets.forEach((a) => {
      const key = broker ? a.type : portfolioGroup(a);
      const value = a.position.current_amount != null ? a.position.current_amount : a.position.invested_amount;
      map.set(key, (map.get(key) || 0) + value);
    });
    return [...map.entries()].map(([key, total]) => ({ key, total })).sort((a, b) => b.total - a.total);
  }, [activeSummaryAssets, broker]);

  // ---------- tabela
  const [group, setGroup] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState({ key: 'current', dir: 'desc' });
  const [showArchived, setShowArchived] = useState(false);

  const bankOfAsset = useCallback(
    (asset) => {
      const account = investmentAccounts.find((a) => a.investment_account?.id === asset.investment_account_id);
      return account ? { bank: banks.find((b) => b.id === account.bank_id), account } : { bank: null, account: null };
    },
    [investmentAccounts, banks]
  );

  const allRows = useMemo(() => {
    const list = showArchived ? assetsData?.archived_assets || EMPTY : assetsData?.assets || EMPTY;
    return list
      .map((asset) => {
        const { bank, account } = bankOfAsset(asset);
        const cur = account?.currency || asset.currency || 'BRL';
        const pos = asset.position;
        const valueBased = isValueBasedFixedIncome(asset);
        // Vendido: a vida inteira do ativo (compras, vendas e lucro realizado), nao a posicao zerada.
        const closed = showArchived ? pos.closed : null;
        const avgPrice = closed ? closed.avg_buy_price : valueBased || !pos.quantity ? null : pos.avg_unit_price;
        const sellPrice = closed ? closed.avg_sell_price : null;
        const invested = closed ? closed.bought_amount : pos.invested_amount;
        const current = closed ? closed.sold_amount : pos.current_amount != null ? pos.current_amount : pos.invested_amount;
        const dividends = closed ? closed.dividends_total : pos.dividends_total || 0;
        const profitValue = closed ? closed.profit : current + dividends - invested;
        return {
          id: asset.id,
          asset: { ...asset, currency: cur },
          bankId: bank?.id,
          type: asset.type,
          group: broker ? asset.type : portfolioGroup({ ...asset, currency: cur }),
          code: asset.code || asset.name,
          name: asset.code ? asset.name : '',
          sub: assetSubtitle(asset, bank?.name),
          bankColor: bank?.color_hex || '#8B9A97',
          bankName: bank?.name || '',
          currency: cur,
          avgPrice,
          sellPrice,
          invested,
          current,
          dividends,
          profit: profitValue,
          pct: closed ? closed.return_pct : pos.total_return_pct,
          manualPrice: !asset.price_auto_updated && !valueBased && !showArchived,
          autoPriceTip: autoPriceTip(asset),
          avgPriceBrl: toBrl(avgPrice || 0, cur),
          sellPriceBrl: toBrl(sellPrice || 0, cur),
          investedBrl: toBrl(invested, cur),
          currentBrl: toBrl(current, cur),
          dividendsBrl: toBrl(dividends, cur),
          profitBrl: toBrl(profitValue, cur),
        };
      })
      .filter((r) => !broker || r.bankId === broker.id);
  }, [assetsData, showArchived, bankOfAsset, broker, toBrl]);

  const groupTabs = useMemo(() => {
    const counts = new Map();
    allRows.forEach((r) => counts.set(r.group, (counts.get(r.group) || 0) + 1));
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [allRows]);
  const activeGroup = groupTabs.some(([key]) => key === group) ? group : '';

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    const pick = SORT_VALUE[sort.key];
    const dir = sort.dir === 'asc' ? 1 : -1;
    return allRows
      .filter((r) => (!activeGroup || r.group === activeGroup) && (!term || `${r.code} ${r.name}`.toLowerCase().includes(term)))
      .sort((a, b) => {
        const va = pick(a);
        const vb = pick(b);
        return va < vb ? -dir : va > vb ? dir : 0;
      });
  }, [allRows, activeGroup, search, sort]);

  function toggleSort(key) {
    setSort((prev) => (prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'name' ? 'asc' : 'desc' }));
  }

  // ---------- valor manual (ex.: IPCA+): editado direto na tabela
  const [editingId, setEditingId] = useState(null);
  const [editingValue, setEditingValue] = useState('');
  const [savingPrice, setSavingPrice] = useState(false);
  const settledRef = useRef(false);

  // Aplica o novo valor na tabela e nos cartoes em memoria (mesma conta do
  // backend para ativos de preco manual), sem refazer o GET - evita a tela piscar.
  function applyPriceLocally(assetId, unitPrice) {
    const patch = (a) => {
      if (a.id !== assetId) return a;
      const { quantity, invested_amount: invested, dividends_total: divs } = a.position;
      const currentAmount = unitPrice != null ? quantity * unitPrice : null;
      const base = currentAmount != null ? currentAmount : invested;
      return {
        ...a,
        current_unit_price: unitPrice,
        position: {
          ...a.position,
          current_amount: currentAmount,
          total_return_pct: invested > 0 ? ((base + (divs || 0)) / invested - 1) * 100 : null,
        },
      };
    };
    setAssetsData((prev) => (prev ? { ...prev, assets: prev.assets?.map(patch), archived_assets: prev.archived_assets?.map(patch) } : prev));
    setSummaryAll((prev) => withManualPrice(prev, assetId, unitPrice));
  }

  const priceEdit = {
    editingId,
    value: editingValue,
    saving: savingPrice,
    onChange: setEditingValue,
    onStart: (row) => {
      settledRef.current = false;
      setEditingId(row.id);
      setEditingValue(numberToMasked(row.current));
    },
    onCancel: () => {
      settledRef.current = true;
      setEditingId(null);
    },
    onSave: async (row) => {
      if (settledRef.current) return;
      settledRef.current = true;
      const total = maskToNumber(editingValue);
      const quantity = row.asset.position.quantity || 0;
      const unitPrice = quantity > 0 && total > 0 ? total / quantity : null;
      setSavingPrice(true);
      try {
        await investmentsApi.updateAsset(row.id, { current_unit_price: unitPrice });
        applyPriceLocally(row.id, unitPrice);
        // O preco manual vale tambem para os meses passados da serie, que so' o backend calcula.
        reloadEvolution();
        showSuccess('Valor atualizado com sucesso.');
        setEditingId(null);
      } catch (err) {
        settledRef.current = false; // o campo continua aberto: permite tentar de novo
        showError(err.message || 'Não foi possível atualizar o valor.');
      } finally {
        setSavingPrice(false);
      }
    },
  };

  // ---------- modais
  const [detailAsset, setDetailAsset] = useState(null);
  const [editingAsset, setEditingAsset] = useState(null);
  const [trade, setTrade] = useState(null);

  function reload() {
    reloadAssets();
    reloadBanks();
    reloadAccounts();
  }

  const detailBank = detailAsset ? bankOfAsset(detailAsset) : null;
  const tradeAccount = trade ? bankOfAsset(trade.asset).account : null;

  // Cotacao das moedas das corretoras de fora (ex.: US$ 1 = R$ 5,42), embaixo dos bancos.
  const foreignCurrencies = [...new Set(investmentAccounts.map((a) => a.currency).filter((c) => c && c !== 'BRL'))];
  const quoteLine = foreignCurrencies
    .filter((c) => rateOf[c])
    .map((c) => `${fmt(1, c).replace(/,00$/, '')} = ${fmt(rateOf[c])}`)
    .join(' · ');

  return (
    <div className="screen active">
      <div className="acct-topbar">
        <div className="bank-title">
          {broker ? (
            <BankLogo bank={broker} size={56} />
          ) : (
            <div className="bank-logo acct-all-logo" style={{ width: 56, height: 56 }}>
              <IconWallet />
            </div>
          )}
          <div>
            <h1>{broker ? broker.name : 'Carteira'}</h1>
            {broker ? (
              <div className="bank-sub">
                Patrimônio<span className="bank-sub-extra"> nesta corretora</span>{' '}
                <b className="num">{summaryLoading && !summaryAll ? '—' : money(equity)}</b>
              </div>
            ) : (
              <p className="page-sub">Todos os seus investimentos.</p>
            )}
          </div>
        </div>
        <div className="acct-side">
          {brokers.length > 1 && (
            <BankStrip banks={brokers} selectedId={broker?.id} onSelect={selectBank} allLabel="Todas as corretoras" AllIcon={IconWallet} />
          )}
          {quoteLine && (
            <div className="iv-quote num" title={quotesData?.updated_at ? `Cotação de ${new Date(quotesData.updated_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : undefined}>
              {quoteLine}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-4" style={{ marginBottom: 20 }}>
        {cards.map((c) => (
          <div className="card stat-card" key={c.label} style={{ '--stripe': c.stripe }}>
            <div className="label">{c.label}</div>
            {summaryLoading && !summaryAll ? (
              <Skeleton width={120} height={24} />
            ) : (
              <>
                <div className="value num">{c.value}</div>
                {c.detail && <div className={`delta ${c.detailClass || ''}`}>{c.detail}</div>}
              </>
            )}
          </div>
        ))}
      </div>

      <div className="iv-columns">
        <EvolutionCard evolution={evolution} loading={evolutionLoading} />
        <AllocationCard
          groups={allocation}
          money={money}
          loading={summaryLoading && !summaryAll}
          selected={activeGroup}
          onSelect={(key) => {
            setShowArchived(false);
            setGroup(key);
          }}
        />
      </div>

      <div className="bank-tabs iv-tabs">
        {[['', 'Todos', allRows.length], ...groupTabs.map(([key, count]) => [key, assetTypeLabel(key), count])].map(([key, label, count]) => (
          <button type="button" key={key || 'all'} className={`bank-tab${activeGroup === key ? ' active' : ''}`} onClick={() => setGroup(key)}>
            {label}
            <span className="bank-tab-count num">{count}</span>
          </button>
        ))}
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
        {!assetsLoading && rows.length === 0 ? (
          <div className="empty-card">
            <EmptyState
              icon={allRows.length ? IconSearch : IconWallet}
              title={showArchived ? 'Nenhum ativo vendido' : allRows.length ? 'Nenhum ativo encontrado' : 'Nenhum ativo na carteira'}
              subtitle={allRows.length ? 'Troque o tipo ou a busca.' : 'Registre uma compra pelo botão +.'}
            />
          </div>
        ) : (
          <AssetsTable
            rows={rows}
            loading={assetsLoading}
            sort={sort}
            onSort={toggleSort}
            onOpen={setDetailAsset}
            priceEdit={priceEdit}
            archived={showArchived}
          />
        )}
      </div>

      {(showArchived || (assetsData?.archived_assets || EMPTY).length > 0) && (
        <div className="iv-archived">
          <button type="button" onClick={() => setShowArchived((v) => !v)}>
            {showArchived
              ? 'Voltar para a carteira'
              : `Ver ${assetsData.archived_assets.length} ${assetsData.archived_assets.length === 1 ? 'ativo vendido' : 'ativos vendidos'} (arquivados)`}
          </button>
        </div>
      )}

      <AssetDetailModal
        open={!!detailAsset && !editingAsset && !trade}
        asset={detailAsset}
        bankName={detailBank?.bank?.name}
        onClose={() => setDetailAsset(null)}
        onEdit={(asset) => setEditingAsset(asset)}
        onTrade={(kind, asset) => setTrade({ kind, asset })}
      />

      <NewAssetModal
        open={!!editingAsset}
        asset={editingAsset}
        banks={banks}
        investmentAccounts={investmentAccounts}
        onClose={() => setEditingAsset(null)}
        onSaved={() => {
          setEditingAsset(null);
          setDetailAsset(null);
          reload();
        }}
      />

      <TradeAssetModal
        open={!!trade}
        asset={trade?.asset}
        kind={trade?.kind}
        accountBalance={tradeAccount?.balance ?? null}
        accountCurrency={tradeAccount?.currency || 'BRL'}
        onClose={() => setTrade(null)}
        onSaved={() => {
          setTrade(null);
          setDetailAsset(null);
          reload();
        }}
      />
    </div>
  );
}
