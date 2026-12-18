// Resumo do topo do Dashboard: saldo atual, entrou, saiu até hoje (com o previsto no mês) e sobra prevista, nos cards de número do app; cada um abre o detalhe.
// Usado por: pages/dashboard/Dashboard.jsx

import { fmt } from '../../../shared/utils/format';
import Skeleton from '../../../shared/components/feedback/Skeleton';
import { IconChevronDown } from '../../../shared/components/icons/index';
import AnimatedNumber from '../../../shared/components/charts/AnimatedNumber';

function pctText(value) {
  return `${value >= 0 ? '+' : '−'}${Math.round(Math.abs(value))}%`;
}

function StatCard({ label, stripe, onOpen, loading, children }) {
  return (
    <div className="card stat-card dash-stat-card" style={{ '--stripe': stripe }}>
      <div className="label">{label}</div>
      {loading ? (
        <>
          <Skeleton width={110} height={24} style={{ marginBottom: 6 }} />
          <Skeleton width={80} height={12} />
        </>
      ) : (
        children
      )}
      <button type="button" className="stat-card-expand" aria-label={`Ver ${label.toLowerCase()}`} onClick={onOpen}>
        <IconChevronDown style={{ transform: 'rotate(-90deg)' }} />
      </button>
    </div>
  );
}

/** Barra fina: cheio = o que já aconteceu; mais fraco = o que ainda está previsto. */
function Bar({ done, planned, scale, tone }) {
  const doneW = Math.min(done / scale, 1) * 100;
  const plannedW = Math.min(planned / scale, 1 - doneW / 100) * 100;
  return (
    <span className={`dash-sum-bar dash-sum-bar-${tone}`} aria-hidden="true">
      <span className="dash-sum-bar-done" style={{ width: `${doneW}%` }} />
      {planned > 0 && <span className="dash-sum-bar-planned" style={{ left: `${doneW}%`, width: `${plannedW}%` }} />}
    </span>
  );
}

export default function MonthSummary({ insights, loading, onOpen }) {
  const ready = !loading && insights;
  const closed = ready ? !insights.period.is_current : false;
  const balance = ready ? insights.balance : 0;

  // O conteudo dos cards e' montado mesmo carregando: tudo sai daqui, com zero ate os dados chegarem.
  let income = 0;
  let spent = 0;
  let scale = 1;
  let incomeChange = null;
  let sobra = 0;
  let incomeScheduled = 0;
  let projectedIncome = 0;
  let scheduled = 0;
  let projectedSpent = 0;
  if (ready) {
    incomeScheduled = insights.income_scheduled_total;
    projectedIncome = insights.projected_income;
    scheduled = insights.scheduled_total;
    projectedSpent = insights.projected_spent;
    income = insights.income;
    spent = insights.spent;
    // As barras medem contra a renda prevista; se o gasto passar dela, contra o gasto.
    scale = Math.max(insights.projected_income, insights.projected_spent, 1);
    incomeChange = insights.income_previous ? ((income - insights.income_previous) / insights.income_previous) * 100 : null;
    sobra = closed ? income - spent : insights.leftover_forecast;
  }

  return (
    <div className="grid grid-4 dash-sum">
      <StatCard label="Saldo atual" stripe="var(--ink-soft)" loading={!ready} onOpen={() => onOpen('balance')}>
        <div className={`value num ${balance < 0 ? 'neg' : ''}`}><AnimatedNumber value={balance} format={fmt} /></div>
        <div className="delta">nas contas correntes</div>
      </StatCard>

      <StatCard label="Entrou" stripe="var(--teal)" loading={!ready} onOpen={() => onOpen('income')}>
        <div className="value num pos"><AnimatedNumber value={income} format={fmt} /></div>
        {closed ? (
          <div className="delta">{incomeChange == null ? 'receitas do mês' : `${pctText(incomeChange)} que o mês passado`}</div>
        ) : (
          <>
            <Bar done={income} planned={incomeScheduled} scale={scale} tone="in" />
            <div className="delta">{fmt(projectedIncome)} previsto no mês</div>
          </>
        )}
      </StatCard>

      <StatCard label={closed ? 'Saiu' : 'Saiu até hoje'} stripe="var(--brick)" loading={!ready} onOpen={() => onOpen('expense')}>
        <div className="value num neg"><AnimatedNumber value={spent} format={fmt} /></div>
        {closed ? (
          <div className="delta">{income > 0 ? `${Math.round((spent / income) * 100)}% da renda` : 'despesas do mês'}</div>
        ) : (
          <>
            <Bar done={spent} planned={scheduled} scale={scale} tone="out" />
            <div className="delta">{fmt(projectedSpent)} previsto no mês</div>
          </>
        )}
      </StatCard>

      <StatCard label={closed ? 'Sobrou' : 'Sobra prevista'} stripe="var(--gold)" loading={!ready} onOpen={() => onOpen('leftover')}>
        <div className={`value num ${sobra < 0 ? 'neg' : ''}`}><AnimatedNumber value={sobra} format={fmt} /></div>
        <div className="delta">
          {closed
            ? income > 0
              ? `${Math.round((sobra / income) * 100)}% da renda`
              : 'no mês'
            : projectedIncome > 0
              ? `${Math.round((sobra / projectedIncome) * 100)}% da renda prevista`
              : 'entrou menos o que sai'}
        </div>
      </StatCard>
    </div>
  );
}
