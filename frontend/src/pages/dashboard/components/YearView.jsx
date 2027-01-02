// Dashboard de um ano: os mesmos cards do mês, com o ano inteiro e a comparação com o anterior.
// Usado por: pages/dashboard/Dashboard.jsx

import { useMemo, useState } from 'react';
import { dashboardApi } from '../../../api/resources';
import { useFetch } from '../../../shared/hooks/useFetch';
import TransactionsDrilldownModal from '../../../shared/ui/modals/dashboard/TransactionsDrilldownModal';
import YearBreakdownModal from '../../../shared/ui/modals/dashboard/YearBreakdownModal';
import { leftoverOf, yearFacts } from '../utils/insights';
import YearSummary from './YearSummary';
import CategoriesCard from './CategoriesCard';
import YearPaceCard from './YearPaceCard';
import YearHeatmapCard from './YearHeatmapCard';
import LeftoverHistoryCard from './LeftoverHistoryCard';
import InvestmentsStrip from './InvestmentsStrip';

const EMPTY = [];
const BREAKDOWNS = {
  income: { title: 'Entrou no ano', valueOf: (m) => m.income, tone: 'pos' },
  expense: { title: 'Saiu no ano', valueOf: (m) => m.expense, tone: 'neg' },
  invested: { title: 'Investiu no ano', valueOf: (m) => m.invested, tone: 'dash-gold' },
  leftover: { title: 'Sobrou na conta', valueOf: leftoverOf, showParts: true },
};

export default function YearView({ year, categoryById, onOpenMonth }) {
  // { kind: 'income' | 'expense' | 'invested' | 'leftover' | 'category', ... }
  const [detail, setDetail] = useState(null);
  const close = () => setDetail(null);

  const { data: insights, initialLoading } = useFetch((signal) => dashboardApi.yearInsights(year, signal), [year], {
    cacheKey: 'dash.year',
  });
  const loading = initialLoading || !insights;
  const months = insights?.months || EMPTY;
  const categories = useMemo(() => (insights?.categories || EMPTY).map((c) => ({ ...c, average: c.previous })), [insights]);
  const breakdown = BREAKDOWNS[detail?.kind];

  return (
    <>
      <YearSummary year={year} insights={insights} loading={loading} onOpen={(kind) => setDetail({ kind })} />

      <div className="dash-row">
        <CategoriesCard
          categories={categories}
          loading={loading}
          year={year}
          hasPrevious={!!insights?.previous}
          onOpen={(c) => setDetail({ kind: 'category', id: c.id, name: c.name })}
        />
        <YearPaceCard insights={insights} loading={loading} />
      </div>

      <div className="dash-row dash-row-alt">
        <YearHeatmapCard months={months} loading={loading} onOpenMonth={onOpenMonth} />
        <LeftoverHistoryCard history={months} loading={loading} onOpenMonth={onOpenMonth} />
      </div>

      <InvestmentsStrip year={year} />

      {breakdown && <YearBreakdownModal open onClose={close} months={months} facts={yearFacts(insights, detail.kind)} onOpenMonth={onOpenMonth} {...breakdown} />}
      {detail?.kind === 'category' && (
        <TransactionsDrilldownModal
          open
          onClose={close}
          title={`${detail.name} em ${year}`}
          year={year}
          type="expense"
          categoryId={detail.id}
          categoryById={categoryById}
        />
      )}
    </>
  );
}
