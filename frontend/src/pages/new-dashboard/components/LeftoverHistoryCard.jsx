// Card "Quanto sobra por mês" do Novo dashboard: entrou x saiu x investiu nos últimos 12 meses e a % da renda guardada; o mês atual (ainda aberto) aparece mas fica fora da % e do melhor mês.
// Usado por: pages/new-dashboard/NewDashboard.jsx

import { fmt, monthLabel } from '../../../shared/utils/format';
import Skeleton from '../../../shared/components/feedback/Skeleton';
import EmptyState from '../../../shared/components/feedback/EmptyState';
import { IconChart } from '../../../shared/components/icons/index';
import { savingsRate } from '../utils/insights';

export default function LeftoverHistoryCard({ history, loading }) {
  const now = new Date();
  // Tudo real: no mes atual, o que entrou e saiu ate hoje (sem previsao).
  const months = history.map((m) => ({
    ...m,
    expenseShown: m.expense,
    // invested e' o aporte liquido: negativo quando resgatou mais do que aportou (barra zerada).
    invested: Math.max(m.invested || 0, 0),
    invested_raw: m.invested,
    rate: savingsRate(m.income, m.expense),
    open: m.year === now.getFullYear() && m.month === now.getMonth() + 1,
  }));
  const max = Math.max(1, ...months.map((m) => Math.max(m.income, m.expenseShown, m.invested)));
  const withIncome = months.filter((m) => m.income > 0);
  // O mes atual ainda nao fechou (o % dele muda ate o fim): so' meses fechados entram na conta.
  const closedWithIncome = withIncome.filter((m) => !m.open);
  const totalIncome = closedWithIncome.reduce((s, m) => s + m.income, 0);
  const totalExpense = closedWithIncome.reduce((s, m) => s + m.expenseShown, 0);
  const overall = savingsRate(totalIncome, totalExpense);
  const closedCount = months.filter((m) => !m.open).length;
  const best = [...closedWithIncome].sort((a, b) => b.rate - a.rate)[0];

  return (
    <section className="card dv-card nd-card">
      <div className="dv-head">
        <h2 className="dv-title">Quanto sobra por mês</h2>
        <span className="nd-head-note">% da renda guardada</span>
      </div>
      <div className="nd-body nd-hist-body">
        {loading ? (
          <Skeleton height={250} />
        ) : withIncome.length === 0 ? (
          <div className="empty-card">
            <EmptyState icon={IconChart} title="Nenhuma receita nos últimos 12 meses" subtitle="Registre suas receitas para ver quanto sobra." />
          </div>
        ) : (
          <>
            {overall != null && (
              <div className="nd-stat">
                <b className={`num ${overall >= 0 ? 'pos' : 'neg'}`}>{Math.round(overall)}%</b>
                da renda guardada em {closedCount} {closedCount === 1 ? 'mês fechado' : 'meses fechados'}
                {best ? ` · melhor mês: ${monthLabel(best.month).toLowerCase()} (${Math.round(best.rate)}%)` : ''}
              </div>
            )}
            <div className="nd-hist">
              {months.map((m) => (
                <div
                  key={`${m.year}-${m.month}`}
                  className="nd-hist-col"
                  title={`${monthLabel(m.month)} ${m.year}\nEntrou ${fmt(m.income)}\nSaiu ${fmt(m.expenseShown)}${(m.invested_raw ?? 0) < 0 ? `\nResgatou ${fmt(-m.invested_raw)}` : `\nInvestiu ${fmt(m.invested)}`}${m.rate != null ? `\nGuardou ${Math.round(m.rate)}%` : ''}`}
                >
                  <div className="nd-hist-bars">
                    <span className="nd-hist-in" style={{ height: `${(m.income / max) * 100}%` }} />
                    <span className="nd-hist-out" style={{ height: `${(m.expenseShown / max) * 100}%` }} />
                    <span className="nd-hist-inv" style={{ height: `${(m.invested / max) * 100}%` }} />
                  </div>
                  <span className="nd-hist-month num">{monthLabel(m.month).toLowerCase()}</span>
                  <span className={`nd-hist-rate num ${m.rate == null || m.open ? '' : m.rate >= 20 ? 'pos' : 'neg'}`}>
                    {m.rate == null ? '—' : `${Math.round(m.rate)}%`}
                  </span>
                </div>
              ))}
            </div>
            <div className="nd-legend">
              <span>
                <i className="nd-key nd-key-in" />
                Entrou
              </span>
              <span>
                <i className="nd-key nd-key-out" />
                Saiu
              </span>
              <span>
                <i className="nd-key nd-key-inv" />
                Investiu
              </span>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
