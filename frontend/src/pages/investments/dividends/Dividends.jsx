// Página Dividendos (/investimentos/dividendos): histórico, próximos e proventos recorrentes.
// Usado por: app/App.jsx

import { useCallback, useMemo, useState } from 'react';
import { dividendsApi, investmentsApi, quotesApi } from '../../../api/resources';
import { useFetch } from '../../../shared/hooks/useFetch';
import { useBanks } from '../../../shared/hooks/resources/useBanks';
import { useAccounts } from '../../../shared/hooks/resources/useAccounts';
import { investmentAccounts as filterInvestment } from '../../../shared/utils/accounts';
import { fmt, monthLabelFull } from '../../../shared/utils/format';
import { localIsoDate } from '../../../shared/utils/date';
import {
  bankCurrency,
  blurAfterPointer,
  comparePeriod,
  displayValue,
  formatPercent,
  groupByPeriod,
  inCurrency,
  lastTwelveMonthsStart,
  payersByAsset,
  periodShortLabel,
  periodTitle,
  previousMonthKey,
  sumValues,
  variation,
} from '../../../shared/utils/dividends';
import DividendScheduleModal from '../../../shared/ui/modals/dividends/DividendScheduleModal';
import DividendModal from '../../../shared/ui/modals/dividends/DividendModal';
import DividendPeriodDetailModal from '../../../shared/ui/modals/dividends/DividendPeriodDetailModal';
import DividendsHistoryChart from './components/DividendsHistoryChart';
import RecurringCard from './components/RecurringCard';
import TopPayersCard from './components/TopPayersCard';
import { IconExpand } from '../../../shared/components/icons';
import Skeleton from '../../../shared/components/feedback/Skeleton';

const EMPTY_LIST = [];

function NewDividendMenu({ onSingle, onRecurring }) {
  const [open, setOpen] = useState(false);

  function pick(action) {
    setOpen(false);
    action();
  }

  return (
    <div className="dv-new" onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
      {open && <button type="button" className="ui-backdrop" tabIndex={-1} aria-label="Fechar menu" onClick={() => setOpen(false)} />}
      <button type="button" className="period" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        + novo provento
      </button>
      {open && (
        <div className="dv-menu">
          <button type="button" onClick={() => pick(onSingle)}>
            Dividendo avulso
            <span>Um recebimento único</span>
          </button>
          <button type="button" onClick={() => pick(onRecurring)}>
            Provento recorrente
            <span>Se repete automaticamente</span>
          </button>
        </div>
      )}
    </div>
  );
}

function StatCard({ label, value, detail, detailClass = '', stripe, loading, onExpand }) {
  return (
    <div className="card stat-card" style={{ '--stripe': stripe }}>
      <div className="label">{label}</div>
      {loading ? <Skeleton width={110} height={24} /> : <div className="value num">{value}</div>}
      {!loading && detail && <div className={`delta ${detailClass}`}>{detail}</div>}
      {onExpand && (
        <button
          type="button"
          className="dv-expand"
          onClick={(e) => {
            blurAfterPointer(e);
            onExpand();
          }}
          aria-label="Ver o ano por banco"
          title="Ver o ano por banco"
        >
          <IconExpand />
        </button>
      )}
    </div>
  );
}

// Linha de variacao dos cards de total (▲ 12,3% vs ...).
function deltaProps(pct, label) {
  if (pct === null) return { detail: 'sem base de comparação' };
  return {
    detail: `${pct < 0 ? '▼' : '▲'} ${formatPercent(Math.abs(pct))} ${label}`,
    detailClass: pct < 0 ? 'down' : 'up',
  };
}

export default function Dividends() {
  const { data: assetsData, reload: reloadAssets } = useFetch((signal) => investmentsApi.listAssetsLight(signal), []);
  const { data: schedulesData, loading: schedulesLoading, reload: reloadSchedules } = useFetch(
    () => dividendsApi.listSchedules(),
    []
  );
  // Preco medio de cada ativo, usado no yield sobre custo (mesmo cache da Visao geral).
  const { data: summaryData, initialLoading: summaryLoading, reload: reloadSummary } = useFetch(
    (signal) => investmentsApi.summary(undefined, signal),
    [],
    { cacheKey: 'investments.summary' }
  );
  const { data: quotesData } = useFetch(() => quotesApi.list(), []);
  const { banks, reload: reloadBanks } = useBanks();
  const { accounts, reload: reloadAccounts } = useAccounts();

  // Uma UNICA chamada busca todo o historico (sem paginacao no backend):
  // alimenta o grafico, os totais, o ranking e o detalhamento.
  const { data: dividendsData, reload: reloadDividends, loading: dividendsLoading } = useFetch(
    () => dividendsApi.list({ limit: 100000 }),
    []
  );

  const allDividends = dividendsData?.dividends || EMPTY_LIST;
  const assets = assetsData?.assets || EMPTY_LIST;
  const schedules = schedulesData?.dividend_schedules || EMPTY_LIST;
  const loadingDividends = dividendsLoading && !dividendsData;

  const banksById = useMemo(() => new Map(banks.map((b) => [b.id, b])), [banks]);
  const bankByAccountId = useMemo(() => {
    const map = new Map();
    filterInvestment(accounts).forEach((a) => map.set(a.investment_account?.id, banksById.get(a.bank_id)));
    return map;
  }, [accounts, banksById]);
  const bankOf = useCallback((asset) => bankByAccountId.get(asset?.investment_account_id), [bankByAccountId]);
  const currencyOfBank = useCallback((bankId) => bankCurrency(filterInvestment(accounts), bankId), [accounts]);

  // So' aparecem nos filtros os bancos que ja pagaram algum provento.
  const payingBanks = useMemo(() => {
    const map = new Map();
    allDividends.forEach((d) => {
      const bank = bankOf(d.asset);
      if (bank) map.set(bank.id, bank);
    });
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [allDividends, bankOf]);

  const [selectedBankId, setSelectedBankId] = useState('');
  // Um banco que deixou de ter recebimentos (exclusao) volta para "todos".
  const bankFilter = payingBanks.some((b) => b.id === selectedBankId) ? selectedBankId : '';
  // "Todos os bancos" soma em BRL; a tela de um banco usa a moeda dele.
  const currency = bankFilter ? currencyOfBank(bankFilter) : 'BRL';
  const money = (value) => fmt(value, currency);
  const dividends = useMemo(() => {
    if (!bankFilter) return allDividends;
    const ofBank = allDividends.filter((d) => bankOf(d.asset)?.id === bankFilter);
    return inCurrency(ofBank, currency);
  }, [allDividends, bankFilter, bankOf, currency]);
  const visibleSchedules = useMemo(
    () => (bankFilter ? schedules.filter((s) => s.bank_id === bankFilter) : schedules),
    [schedules, bankFilter]
  );

  const [granularity, setGranularity] = useState('month');
  const [periodKey, setPeriodKey] = useState(null);
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState(null);
  const [dividendModalOpen, setDividendModalOpen] = useState(false);
  const [editingDividend, setEditingDividend] = useState(null);

  const chartPeriods = useMemo(
    () =>
      groupByPeriod(dividends, granularity === 'year').map(({ key, items }) => {
        const byBank = new Map();
        items.forEach((d) => {
          const bank = bankOf(d.asset);
          const id = bank?.id || 'sem-banco';
          const part = byBank.get(id) || { id, name: bank?.name || '', color: bank?.color_hex || 'var(--teal)', value: 0 };
          part.value += displayValue(d);
          byBank.set(id, part);
        });
        return {
          key,
          label: periodShortLabel(key),
          fullLabel: periodTitle(key),
          total: sumValues(items),
          // De cima para baixo na barra, em ordem alfabetica inversa.
          parts: [...byBank.values()].sort((a, b) => b.name.localeCompare(a.name, 'pt-BR')),
        };
      }),
    [dividends, granularity, bankOf]
  );

  const today = localIsoDate();
  const currentMonth = today.slice(0, 7);
  const currentYear = today.slice(0, 4);
  const monthNumber = Number(today.slice(5, 7));
  const previousMonth = previousMonthKey(currentMonth);
  const windowStart = lastTwelveMonthsStart(today);

  const monthTotal = sumValues(dividends.filter((d) => d.date.startsWith(currentMonth)));
  const previousMonthTotal = sumValues(dividends.filter((d) => d.date.startsWith(previousMonth)));
  const yearTotal = sumValues(dividends.filter((d) => d.date.startsWith(currentYear)));
  const yearComparison = comparePeriod(dividends, currentYear, today);
  const recent = dividends.filter((d) => d.date >= windowStart && d.date <= today);
  const recentTotal = sumValues(recent);

  const quotesByCurrency = useMemo(
    () => Object.fromEntries((quotesData?.quotes || []).map((q) => [q.currency, q.brl_rate])),
    [quotesData]
  );
  const pending = visibleSchedules.filter(
    (s) => s.active && s.next_due_date.startsWith(currentMonth) && s.next_due_date >= today
  );
  // Valor previsto de um recorrente na moeda da tela. Pagamento futuro usa a
  // cotacao atual; sem cotacao, aparece na moeda original, nunca rotulado errado.
  function scheduleAmount(schedule) {
    const original = assets.find((a) => a.id === schedule.asset_id)?.currency || currencyOfBank(schedule.bank_id);
    const value = schedule.expected_amount || 0;
    if (original === currency) return { value, currency };
    const rate = quotesByCurrency[original];
    return rate ? { value: value * rate, currency: 'BRL' } : { value, currency: original };
  }
  const pendingTotal = pending.reduce((total, s) => total + scheduleAmount(s).value, 0);

  const positionByAssetId = useMemo(
    () => new Map((summaryData?.assets || []).map((a) => [a.id, a.position])),
    [summaryData]
  );
  // O ranking mostra so' o que ainda esta na carteira. Se o resumo falhar, nao
  // ha como saber a posicao e todos aparecem.
  const payers = payersByAsset(recent, positionByAssetId, { history: allDividends, schedules, windowStart }).filter(
    (p) => !summaryData || positionByAssetId.get(p.assetId)?.quantity > 0
  );

  function reload() {
    reloadAssets();
    reloadSchedules();
    reloadSummary();
    reloadBanks();
    reloadAccounts();
    reloadDividends();
  }

  function openDividend(dividend) {
    setEditingDividend(dividend);
    setDividendModalOpen(true);
  }

  function openSchedule(schedule) {
    setEditingSchedule(schedule);
    setScheduleModalOpen(true);
  }

  function closeAndReload(close) {
    close(false);
    reload();
  }

  return (
    <div className="screen active">
      <div className="topbar">
        <div>
          <h1>Dividendos &amp; Proventos</h1>
          <p className="page-sub">Sua renda passiva, mês a mês.</p>
        </div>
        <NewDividendMenu onSingle={() => openDividend(null)} onRecurring={() => openSchedule(null)} />
      </div>

      {payingBanks.length > 1 && (
        <div className="dv-tabs" role="group" aria-label="Filtrar por banco">
          {[{ id: '', name: 'Todos os bancos', color_hex: 'var(--ink-faint)' }, ...payingBanks].map((b) => (
            <button
              type="button"
              key={b.id}
              className={bankFilter === b.id ? 'active' : ''}
              aria-pressed={bankFilter === b.id}
              onClick={() => setSelectedBankId(b.id)}
            >
              <span className="dv-swatch" style={{ background: b.color_hex }} />
              {b.name}
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-4" style={{ marginBottom: 20 }}>
        <StatCard
          label={`Recebido em ${monthLabelFull(monthNumber).toLowerCase()}`}
          value={money(monthTotal)}
          stripe="#0F5C5C"
          loading={loadingDividends}
          {...deltaProps(
            variation(monthTotal, previousMonthTotal),
            `vs ${monthLabelFull(Number(previousMonth.slice(5))).toLowerCase()}`
          )}
        />
        <StatCard
          label={`Recebido em ${currentYear}`}
          value={money(yearTotal)}
          stripe="#C0912F"
          loading={loadingDividends}
          onExpand={yearTotal > 0 ? () => setPeriodKey(currentYear) : undefined}
          {...deltaProps(yearComparison?.pct ?? null, yearComparison?.label)}
        />
        <StatCard
          label="Média mensal (12 meses)"
          value={money(recentTotal / 12)}
          detail={`${money(recentTotal)} no período`}
          stripe="#3D7A8C"
          loading={loadingDividends}
        />
        <StatCard
          label="A cair ainda este mês"
          value={money(pendingTotal)}
          detail={`${pending.length} ${pending.length === 1 ? 'pagamento previsto' : 'pagamentos previstos'}`}
          stripe="#A6432C"
          loading={schedulesLoading && !schedulesData}
        />
      </div>

      <section className="card dv-card" style={{ marginBottom: 20 }}>
        <div className="dv-head">
          <h2 className="dv-title">Histórico de dividendos</h2>
          <div className="dv-toggle">
            <button type="button" className={granularity === 'month' ? 'active' : ''} onClick={() => setGranularity('month')}>
              Mensal
            </button>
            <button type="button" className={granularity === 'year' ? 'active' : ''} onClick={() => setGranularity('year')}>
              Anual
            </button>
          </div>
        </div>
        <div className="dv-chart">
          {loadingDividends ? (
            <Skeleton width="100%" height={260} radius={8} />
          ) : chartPeriods.length === 0 ? (
            <div className="empty-state">Nenhum recebimento registrado ainda.</div>
          ) : (
            <DividendsHistoryChart
              key={granularity}
              periods={chartPeriods}
              currency={currency}
              onBarClick={setPeriodKey}
            />
          )}
        </div>
      </section>

      <div className="dv-columns">
        <RecurringCard
          schedules={visibleSchedules}
          loading={schedulesLoading && !schedulesData}
          banksById={banksById}
          amountOf={scheduleAmount}
          onSelect={openSchedule}
          onCreate={() => openSchedule(null)}
        />
        <TopPayersCard
          payers={payers}
          currency={currency}
          loading={loadingDividends || summaryLoading}
          bankOf={bankOf}
        />
      </div>

      {periodKey && (
        <DividendPeriodDetailModal
          // Escondido (sem desmontar) enquanto um recebimento e' editado, para
          // voltar no mesmo ponto e o ESC nao fechar os dois juntos.
          open={!dividendModalOpen}
          periodKey={periodKey}
          onPeriodChange={setPeriodKey}
          onClose={() => setPeriodKey(null)}
          dividends={allDividends}
          pageBankId={bankFilter}
          bankOf={bankOf}
          currencyOfBank={currencyOfBank}
          onEdit={openDividend}
        />
      )}

      <DividendScheduleModal
        open={scheduleModalOpen}
        schedule={editingSchedule}
        assets={assets}
        bankOf={bankOf}
        onClose={() => setScheduleModalOpen(false)}
        onSaved={() => closeAndReload(setScheduleModalOpen)}
      />

      <DividendModal
        open={dividendModalOpen}
        dividend={editingDividend}
        assets={assets}
        bankOf={bankOf}
        onClose={() => setDividendModalOpen(false)}
        onSaved={() => closeAndReload(setDividendModalOpen)}
        onDeleted={() => closeAndReload(setDividendModalOpen)}
      />
    </div>
  );
}
