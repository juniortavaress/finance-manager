// Dashboard de um mês: resumo, categorias, ritmo, gastos por dia, sobra por mês e investimentos.
// Usado por: pages/dashboard/Dashboard.jsx

import { useState } from 'react';
import { dashboardApi } from '../../../api/resources';
import { useFetch } from '../../../shared/hooks/useFetch';
import TransactionsDrilldownModal from '../../../shared/ui/modals/dashboard/TransactionsDrilldownModal';
import DayExpensesModal from '../../../shared/ui/modals/dashboard/DayExpensesModal';
import LeftoverBreakdownModal from '../../../shared/ui/modals/dashboard/LeftoverBreakdownModal';
import BalanceByBankModal from '../../../shared/ui/modals/dashboard/BalanceByBankModal';
import MonthSummary from './MonthSummary';
import CategoriesCard from './CategoriesCard';
import PaceCard from './PaceCard';
import DailyHeatmapCard from './DailyHeatmapCard';
import LeftoverHistoryCard from './LeftoverHistoryCard';
import InvestmentsStrip from './InvestmentsStrip';

const EMPTY = [];

export default function MonthView({ year, month, categoryById }) {
  // { kind: 'income' | 'expense' | 'leftover' | 'category' | 'day', ... }
  const [detail, setDetail] = useState(null);
  const close = () => setDetail(null);

  const { data: insights, initialLoading } = useFetch(
    (signal) => dashboardApi.insights(year, month, signal),
    [year, month],
    { cacheKey: 'dash.insights' }
  );
  const ready = !initialLoading && insights;

  return (
    <>
      <MonthSummary
        insights={insights}
        loading={!ready}
        onOpen={(kind) => setDetail({ kind })}
      />

      <div className="dash-row">
        <CategoriesCard
          categories={insights?.categories || EMPTY}
          loading={!ready}
          onOpen={(c) => setDetail({ kind: 'category', id: c.id, name: c.name })}
        />
        <PaceCard insights={insights} loading={!ready} />
      </div>

      <div className="dash-row dash-row-alt">
        <DailyHeatmapCard heatmap={insights?.heatmap || EMPTY} loading={!ready} onOpenDay={(date) => setDetail({ kind: 'day', date })} />
        <LeftoverHistoryCard history={insights?.history || EMPTY} loading={!ready} />
      </div>

      <InvestmentsStrip year={year} month={month} />

      {detail?.kind === 'income' && (
        <TransactionsDrilldownModal open onClose={close} title="Receitas do mês" year={year} month={month} type="income" categoryById={categoryById} />
      )}
      {detail?.kind === 'expense' && (
        <TransactionsDrilldownModal open onClose={close} title="Despesas do mês" year={year} month={month} type="expense" categoryById={categoryById} />
      )}
      {detail?.kind === 'category' && (
        <TransactionsDrilldownModal
          open
          onClose={close}
          title={detail.name}
          year={year}
          month={month}
          type="expense"
          categoryId={detail.id}
          categoryById={categoryById}
        />
      )}
      {detail?.kind === 'day' && <DayExpensesModal open onClose={close} date={detail.date} categoryById={categoryById} />}
      {detail?.kind === 'balance' && <BalanceByBankModal open onClose={close} />}
      {detail?.kind === 'leftover' && <LeftoverBreakdownModal open onClose={close} insights={insights} />}
    </>
  );
}
