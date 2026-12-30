// Resumo do ano no topo do Dashboard: entrou, saiu, investiu e sobrou na conta, contra o mesmo período do ano passado.
// Usado por: pages/dashboard/components/YearView.jsx

import { fmt } from '../../../shared/utils/format';
import AnimatedNumber from '../../../shared/components/charts/AnimatedNumber';
import { pctText, yearTotals } from '../utils/insights';
import StatCard from './StatCard';

export default function YearSummary({ insights, loading, onOpen }) {
  const months = insights?.months || [];
  const totals = yearTotals(months);
  const previous = insights?.previous;

  // Uma linha so': a comparacao; a media por mes fica na dica (e no lugar dela sem ano anterior).
  function flowCard(key, label, stripe, tone) {
    const average = `média ${fmt(totals[key] / (months.length || 1))}/mês`;
    const change = previous?.[key] > 0 ? ((totals[key] - previous[key]) / previous[key]) * 100 : null;
    return (
      <StatCard label={label} stripe={stripe} loading={loading} onOpen={() => onOpen(key)}>
        <div className={`value num ${tone}`}>
          <AnimatedNumber value={totals[key]} format={fmt} />
        </div>
        <div className="delta" title={change == null ? undefined : `${average}${insights.is_current ? ' · comparado com o mesmo período' : ''}`}>
          {change == null ? average : `${pctText(change)} que ${insights.year - 1}`}
        </div>
      </StatCard>
    );
  }

  return (
    <div className="grid grid-4 dash-sum dash-sum-year">
      {flowCard('income', 'Entrou no ano', 'var(--teal)', 'pos')}
      {flowCard('expense', 'Saiu no ano', 'var(--brick)', 'neg')}
      {flowCard('invested', 'Investiu no ano', 'var(--gold)', 'dash-gold')}
      <StatCard label="Sobrou na conta" stripe="var(--ink-soft)" loading={loading} onOpen={() => onOpen('leftover')}>
        <div className={`value num ${totals.leftover < 0 ? 'neg' : ''}`}>
          <AnimatedNumber value={totals.leftover} format={fmt} />
        </div>
        <div className="delta" title="Entrou menos o que saiu e o que investiu">
          {totals.income > 0 ? `${Math.round((totals.leftover / totals.income) * 100)}% da renda` : 'no ano'}
        </div>
      </StatCard>
    </div>
  );
}
