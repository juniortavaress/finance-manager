// Página Novo dashboard (/novo-dashboard): a manchete do mês, entrou x saiu x sobra prevista, categorias, ritmo, gastos por dia, sobra por mês e investimentos.
// Usado por: app/App.jsx

import { useCallback, useState } from 'react';
import { dashboardApi } from '../../api/resources';
import { useFetch } from '../../shared/hooks/useFetch';
import { useAuth } from '../../shared/auth/AuthContext';
import { useCategories } from '../../shared/hooks/resources/useCategories';
import { fmt } from '../../shared/utils/format';
import MonthSelector from '../../shared/components/period/MonthSelector';
import Skeleton from '../../shared/components/feedback/Skeleton';
import TransactionsDrilldownModal from '../../shared/ui/modals/dashboard/TransactionsDrilldownModal';
import DayExpensesModal from '../../shared/ui/modals/dashboard/DayExpensesModal';
import LeftoverBreakdownModal from '../../shared/ui/modals/dashboard/LeftoverBreakdownModal';
import BalanceByBankModal from '../../shared/ui/modals/dashboard/BalanceByBankModal';
import MonthSummary from './components/MonthSummary';
import CategoriesCard from './components/CategoriesCard';
import PaceCard from './components/PaceCard';
import DailyHeatmapCard from './components/DailyHeatmapCard';
import LeftoverHistoryCard from './components/LeftoverHistoryCard';
import InvestmentsStrip from './components/InvestmentsStrip';
import { headline } from './utils/insights';

const EMPTY = [];
const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

function todayPeriod() {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

const pad = (n) => String(n).padStart(2, '0');
const monthKey = (p) => `${p.year}-${pad(p.month)}`;

// "Boa tarde, Ana · quarta, 9 de dezembro"
function greetingLine(name) {
  const now = new Date();
  const hour = now.getHours();
  const period = hour >= 5 && hour < 12 ? 'Bom dia' : hour >= 12 && hour < 18 ? 'Boa tarde' : 'Boa noite';
  const firstName = name?.trim().split(/\s+/)[0];
  return `${firstName ? `${period}, ${firstName}` : period} · ${WEEKDAYS[now.getDay()]}, ${now.getDate()} de ${MONTHS[now.getMonth()]}`;
}

function Headline({ insights }) {
  const h = headline(insights);
  return (
    <h1 className={`nd-headline nd-tone-${h.tone}`}>
      {h.lead} {h.highlight && <em>{h.highlight}</em>}
      {h.value != null && <em className="num">{fmt(h.value)}</em>} {h.tail}
    </h1>
  );
}

export default function NewDashboard() {
  const { user } = useAuth();
  const { categories: allCategories } = useCategories();
  const categoryById = useCallback((id) => allCategories.find((c) => c.id === id), [allCategories]);
  const [period, setPeriod] = useState(todayPeriod());
  // { kind: 'income' | 'expense' | 'leftover' | 'category' | 'day', ... }
  const [detail, setDetail] = useState(null);

  const { data: insights, initialLoading } = useFetch(
    (signal) => dashboardApi.insights(period.year, period.month, signal),
    [period.year, period.month],
    { cacheKey: 'dash.insights' }
  );
  const ready = !initialLoading && insights;
  // Saldo das contas correntes: mesma chamada e cache do Dashboard atual.
  const { data: summary, initialLoading: summaryLoading } = useFetch(
    () => dashboardApi.summary(period.year, period.month),
    [period.year, period.month],
    { cacheKey: 'dash.summary' }
  );

  function selectMonth(ym) {
    setPeriod({ year: Number(ym.slice(0, 4)), month: Number(ym.slice(5, 7)) });
    setDetail(null);
  }
  const close = () => setDetail(null);

  return (
    <div className="screen active nd-page">
      <div className="topbar nd-topbar">
        <p className="page-sub">{greetingLine(user?.name)}</p>
        <MonthSelector month={monthKey(period)} max={monthKey(todayPeriod())} onChange={selectMonth} />
      </div>

      {ready ? <Headline insights={insights} /> : <Skeleton width="70%" height={30} style={{ marginBottom: 8 }} />}

      <MonthSummary
        insights={insights}
        loading={!ready}
        balance={summary?.saldo_total}
        balanceLoading={summaryLoading}
        onOpen={(kind) => setDetail({ kind })}
      />

      <div className="nd-row">
        <CategoriesCard
          categories={insights?.categories || EMPTY}
          loading={!ready}
          isCurrent={!!insights?.period.is_current}
          onOpen={(c) => setDetail({ kind: 'category', id: c.id, name: c.name })}
        />
        <PaceCard insights={insights} loading={!ready} />
      </div>

      <div className="nd-row nd-row-alt">
        <DailyHeatmapCard heatmap={insights?.heatmap || EMPTY} loading={!ready} onOpenDay={(date) => setDetail({ kind: 'day', date })} />
        <LeftoverHistoryCard history={insights?.history || EMPTY} loading={!ready} />
      </div>

      <InvestmentsStrip year={period.year} month={period.month} />

      {detail?.kind === 'income' && (
        <TransactionsDrilldownModal open onClose={close} title="Receitas do mês" year={period.year} month={period.month} type="income" categoryById={categoryById} />
      )}
      {detail?.kind === 'expense' && (
        <TransactionsDrilldownModal open onClose={close} title="Despesas do mês" year={period.year} month={period.month} type="expense" categoryById={categoryById} />
      )}
      {detail?.kind === 'category' && (
        <TransactionsDrilldownModal
          open
          onClose={close}
          title={detail.name}
          year={period.year}
          month={period.month}
          type="expense"
          categoryId={detail.id}
          categoryById={categoryById}
        />
      )}
      {detail?.kind === 'day' && <DayExpensesModal open onClose={close} date={detail.date} categoryById={categoryById} />}
      {detail?.kind === 'balance' && <BalanceByBankModal open onClose={close} />}
      {detail?.kind === 'leftover' && <LeftoverBreakdownModal open onClose={close} insights={insights} />}
    </div>
  );
}
