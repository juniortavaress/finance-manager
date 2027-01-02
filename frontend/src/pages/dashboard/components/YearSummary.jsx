// Resumo do ano no Dashboard: entrou, saiu, investiu e sobrou na conta; cada linha abre o ano mês a mês.
// Usado por: pages/dashboard/components/YearView.jsx

import { fmt } from '../../../shared/utils/format';
import { incomeShareText, pctText, yearTotals } from '../utils/insights';
import SummaryCard from './SummaryCard';

export default function YearSummary({ year, insights, loading, onOpen }) {
  const months = insights?.months || [];
  const totals = yearTotals(months);
  const previous = insights?.previous;

  // Na dica da linha: a comparacao com o ano anterior ou, sem ele, a media por mes.
  function detailOf(key) {
    if (previous?.[key] > 0) return `${pctText(((totals[key] - previous[key]) / previous[key]) * 100)} que ${year - 1}${insights.is_current ? ', no mesmo período' : ''}`;
    return `média de ${fmt(totals[key] / (months.length || 1))} por mês`;
  }

  const rows = [
    { key: 'income', label: 'Entrou', value: totals.income, tone: 'in', detail: detailOf('income') },
    { key: 'expense', label: 'Saiu', value: totals.expense, tone: 'out', detail: detailOf('expense') },
    { key: 'invested', label: 'Investiu', value: totals.invested, tone: 'inv', detail: detailOf('invested') },
    { key: 'leftover', label: 'Sobrou', value: totals.leftover, tone: 'rest', detail: 'Entrou menos o que saiu e o que investiu' },
  ];

  return (
    <SummaryCard
      title={`Resumo de ${year}`}
      note={incomeShareText(totals.leftover, totals.income, true)}
      rows={rows}
      scale={Math.max(totals.income, totals.expense, totals.invested, 1)}
      loading={loading}
      onOpen={onOpen}
    />
  );
}
