// Resumo do topo do Novo dashboard: saldo atual, entrou, saiu até hoje (com o previsto no mês) e sobra prevista; cada um abre o detalhe.
// Usado por: pages/new-dashboard/NewDashboard.jsx

import { fmt } from '../../../shared/utils/format';
import Skeleton from '../../../shared/components/feedback/Skeleton';
import { IconChevronDown } from '../../../shared/components/icons/index';

function pctText(value) {
  return `${value >= 0 ? '+' : '−'}${Math.round(Math.abs(value))}%`;
}

function Column({ label, onClick, children }) {
  return (
    <button type="button" className="nd-sum-col" onClick={onClick}>
      <span className="nd-sum-label">
        {label}
        <IconChevronDown aria-hidden="true" className="nd-sum-arrow" />
      </span>
      {children}
    </button>
  );
}

export default function MonthSummary({ insights, loading, balance, balanceLoading, onOpen }) {
  if (loading || !insights) {
    return (
      <div className="nd-sum">
        {[0, 1, 2, 3].map((i) => (
          <div className="nd-sum-col" key={i}>
            <Skeleton width={70} height={12} style={{ marginBottom: 10 }} />
            <Skeleton width={160} height={26} />
          </div>
        ))}
      </div>
    );
  }

  const {
    period,
    income,
    income_previous: incomePrev,
    income_scheduled_total: incomeScheduled,
    projected_income: projectedIncome,
    spent,
    scheduled_total: scheduledTotal,
    projected_spent: projected,
    leftover,
  } = insights;
  const closed = !period.is_current;
  // A barra mede contra a renda; se o gasto passar dela, contra o gasto.
  const scale = Math.max(projectedIncome, projected, 1);
  const prevMarker = insights.spent_previous_same_day / scale;
  const incomeChange = incomePrev ? ((income - incomePrev) / incomePrev) * 100 : null;
  const sobra = closed ? income - spent : leftover.previous_pace;
  return (
    <div className="nd-sum">
      <Column label="Saldo atual" onClick={() => onOpen('balance')}>
        {balanceLoading ? (
          <Skeleton width={140} height={26} />
        ) : (
          <span className={`nd-sum-value num ${balance < 0 ? 'neg' : ''}`}>{fmt(balance ?? 0)}</span>
        )}
        <span className="nd-sum-detail">nas contas correntes</span>
      </Column>

      <Column label="Entrou" onClick={() => onOpen('income')}>
        <span className="nd-sum-value num pos">{fmt(income)}</span>
        {closed ? (
          <span className="nd-sum-detail">{incomeChange == null ? 'receitas do mês' : `${pctText(incomeChange)} que o mês passado`}</span>
        ) : (
          <>
            <span className="nd-sum-bar">
              <span className="nd-sum-bar-in" style={{ width: `${Math.min(income / scale, 1) * 100}%` }} />
              {incomeScheduled > 0 && (
                <span
                  className="nd-sum-bar-in-scheduled"
                  style={{ left: `${Math.min(income / scale, 1) * 100}%`, width: `${Math.min(incomeScheduled / scale, 1) * 100}%` }}
                />
              )}
            </span>
            <span className="nd-sum-detail">
              <b>{fmt(projectedIncome)} previsto no mês</b>
            </span>
          </>
        )}
      </Column>

      <Column label={closed ? 'Saiu' : 'Saiu até hoje'} onClick={() => onOpen('expense')}>
        <span className="nd-sum-value num neg">{fmt(spent)}</span>
        <span className="nd-sum-bar">
          <span className="nd-sum-bar-spent" style={{ width: `${Math.min(spent / scale, 1) * 100}%` }} />
          {scheduledTotal > 0 && (
            <span
              className="nd-sum-bar-scheduled"
              style={{ left: `${Math.min(spent / scale, 1) * 100}%`, width: `${Math.min(scheduledTotal / scale, 1) * 100}%` }}
            />
          )}
          {!closed && prevMarker > 0 && <span className="nd-sum-bar-marker" style={{ left: `${Math.min(prevMarker, 1) * 100}%` }} />}
        </span>
        <span className="nd-sum-detail">
          {closed ? (
            income > 0 ? `${Math.round((spent / income) * 100)}% da renda` : 'despesas do mês'
          ) : (
            <>
              <b>{fmt(projected)} previsto no mês</b>
            </>
          )}
        </span>
      </Column>

      <Column label={closed ? 'Sobrou' : 'Sobra prevista'} onClick={() => onOpen('leftover')}>
        <span className={`nd-sum-value num ${sobra < 0 ? 'neg' : ''}`}>{fmt(sobra)}</span>
        <span className="nd-sum-detail">
          {closed ? (
            income > 0 ? `${Math.round((sobra / income) * 100)}% da renda` : 'no mês'
          ) : (
            <>
              se o dia a dia voltar ao ritmo do mês passado ·{' '}
              <b className={leftover.current_pace < 0 ? 'neg' : 'pos'}>
                no ritmo atual, {leftover.current_pace < 0 ? `faltam ${fmt(-leftover.current_pace)}` : `sobram ${fmt(leftover.current_pace)}`}
              </b>
            </>
          )}
        </span>
      </Column>
    </div>
  );
}
