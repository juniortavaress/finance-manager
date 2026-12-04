// Página inicial (/): saldo, receitas e despesas do período, faturas e gráficos.
// Usado por: app/App.jsx

import { useCallback, useMemo, useState } from 'react';
import { dashboardApi } from '../../api/resources';
import { useFetch } from '../../shared/hooks/useFetch';
import { useAuth } from '../../shared/auth/AuthContext';
import { useAccounts } from '../../shared/hooks/resources/useAccounts';
import { useCategories } from '../../shared/hooks/resources/useCategories';
import {
  checkingAccounts as filterChecking,
  creditCardAccounts as filterCreditCard,
  investmentAccounts as filterInvestment,
} from '../../shared/utils/accounts';
import { expenseCategories as filterExpense, incomeCategories as filterIncome } from '../../shared/utils/categories';
import { fmt, monthLabel, monthLabelFull, fmtDateShort } from '../../shared/utils/format';
import { hexToRgba } from './utils/color';
import TransactionModal from '../../shared/ui/modals/transactions/TransactionModal';
import TransactionsDrilldownModal from '../../shared/ui/modals/dashboard/TransactionsDrilldownModal';
import InvoicesDrilldownModal from '../../shared/ui/modals/dashboard/InvoicesDrilldownModal';
import BalanceByBankModal from '../../shared/ui/modals/dashboard/BalanceByBankModal';
import IncomeExpenseChart from './components/IncomeExpenseChart';
import BalanceEvolutionChart from './components/BalanceEvolutionChart';
import PeriodGranularitySelect from './components/PeriodGranularitySelect';
import Skeleton from '../../shared/components/feedback/Skeleton';
import AnimatedNumber from './components/AnimatedNumber';
import { IconChevronDown } from '../../shared/components/icons/index';
import { localIsoDate } from '../../shared/utils/date';

function todayPeriod() {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

// "Bom dia, Ana": o periodo pela hora do aparelho e so' o primeiro nome.
function greeting(name) {
  const hour = new Date().getHours();
  const period = hour >= 5 && hour < 12 ? 'Bom dia' : hour >= 12 && hour < 18 ? 'Boa tarde' : 'Boa noite';
  const firstName = name?.trim().split(/\s+/)[0];
  return firstName ? `${period}, ${firstName}` : period;
}

export default function Dashboard() {
  const { user } = useAuth();
  const { accounts } = useAccounts();
  const { categories: allCategories } = useCategories();
  const categoryById = useCallback((id) => allCategories.find((c) => c.id === id), [allCategories]);
  const checkingAccounts = useMemo(() => filterChecking(accounts), [accounts]);
  const creditCardAccounts = useMemo(() => filterCreditCard(accounts), [accounts]);
  const investmentAccounts = useMemo(() => filterInvestment(accounts), [accounts]);
  const expenseCategories = useMemo(() => filterExpense(allCategories), [allCategories]);
  const incomeCategories = useMemo(() => filterIncome(allCategories), [allCategories]);
  const [period, setPeriod] = useState(todayPeriod());
  const [modalOpen, setModalOpen] = useState(false);
  const [rdGranularity, setRdGranularity] = useState('monthly');
  const [evoGranularity, setEvoGranularity] = useState('monthly');
  const [drilldown, setDrilldown] = useState(null);

  const { data: summary, initialLoading: summaryLoading, reload: reloadSummary } = useFetch(
    () => dashboardApi.summary(period.year, period.month),
    [period.year, period.month],
    { cacheKey: 'dash.summary' }
  );
  const { data: catData, initialLoading: catsLoading, reload: reloadCats } = useFetch(
    () => dashboardApi.spendingByCategory(period.year, period.month),
    [period.year, period.month],
    { cacheKey: 'dash.categories' }
  );
  const { data: bankData, initialLoading: banksLoading, reload: reloadBanks } = useFetch(() => dashboardApi.balanceByBank(), [], {
    cacheKey: 'dash.banks',
  });
  const { data: rdData, initialLoading: rdLoading } = useFetch(() => dashboardApi.incomeVsExpense(rdGranularity), [rdGranularity], {
    cacheKey: 'dash.rd',
  });
  const { data: evoData, initialLoading: evoLoading } = useFetch(() => dashboardApi.balanceEvolution(evoGranularity), [evoGranularity], {
    cacheKey: 'dash.evo',
  });
  const { data: txData, initialLoading: txLoading, reload: reloadTx } = useFetch(() => dashboardApi.recentTransactions(5), [], {
    cacheKey: 'dash.recent',
  });
  const { data: invData, initialLoading: invLoading, reload: reloadInvoices } = useFetch(() => dashboardApi.upcomingInvoices(), [], {
    cacheKey: 'dash.invoices',
  });

  const latestPeriod = todayPeriod();
  const atLatestPeriod = period.year === latestPeriod.year && period.month === latestPeriod.month;

  function shiftMonth(delta) {
    setPeriod((p) => {
      let month = p.month + delta;
      let year = p.year;
      if (month > 12) {
        month = 1;
        year += 1;
      } else if (month < 1) {
        month = 12;
        year -= 1;
      }
      if (year > latestPeriod.year || (year === latestPeriod.year && month > latestPeriod.month)) {
        return { year: latestPeriod.year, month: latestPeriod.month };
      }
      return { year, month };
    });
  }

  function handleCreated() {
    reloadSummary();
    reloadCats();
    reloadBanks();
    reloadTx();
    reloadInvoices();
  }

  const categories = [...(catData?.categories || [])].sort(
    (a, b) => Math.max(b.total, b.budget_amount || 0) - Math.max(a.total, a.budget_amount || 0)
  );
  const catMax = Math.max(1, ...categories.map((c) => c.total), ...categories.map((c) => c.budget_amount || 0));

  // A que vence antes vem primeiro (o servidor so' ordena dentro de cada cartao).
  const invoices = [...(invData?.invoices || [])].sort((a, b) => a.due_date.localeCompare(b.due_date));

  const rdPeriods = rdData?.periods || [];
  const evoPeriods = evoData?.periods || [];

  return (
    <div className="screen active">
      <div className="topbar">
        <div>
          <h1>{greeting(user?.name)}</h1>
          <p className="page-sub">Aqui está o resumo das suas finanças.</p>
        </div>
        <div className="period period-nav">
          <button type="button" className="period-nav-btn" onClick={() => shiftMonth(-1)}>
            ◀
          </button>
          <span>
            {monthLabelFull(period.month)} {period.year}
          </span>
          <button
            type="button"
            className="period-nav-btn"
            onClick={() => shiftMonth(1)}
            disabled={atLatestPeriod}
          >
            ▶
          </button>
        </div>
      </div>

      <div className="grid grid-4" style={{ marginBottom: 20 }}>
        <div className="card stat-card" style={{ '--stripe': 'var(--teal)' }}>
          <div className="label">Saldo total</div>
          {summaryLoading ? (
            <>
              <Skeleton width={110} height={24} style={{ marginBottom: 6 }} />
              <Skeleton width={80} height={12} />
            </>
          ) : (
            <>
              <div className="value num"><AnimatedNumber value={summary?.saldo_total ?? 0} /></div>
              <div className="delta">contas correntes</div>
            </>
          )}
          <button
            type="button"
            className="stat-card-expand"
            title="Ver saldo por banco"
            onClick={() => setDrilldown({ kind: 'balance' })}
          >
            <IconChevronDown style={{ transform: 'rotate(-90deg)' }} />
          </button>
        </div>
        <div className="card stat-card" style={{ '--stripe': 'var(--gold)' }}>
          <div className="label">Receitas do mês</div>
          {summaryLoading ? (
            <>
              <Skeleton width={110} height={24} style={{ marginBottom: 6 }} />
              <Skeleton width={80} height={12} />
            </>
          ) : (
            <>
              <div className="value num"><AnimatedNumber value={summary?.receitas_mes ?? 0} /></div>
              <div className="delta">{summary?.receitas_mes_qtd ?? 0} entradas</div>
            </>
          )}
          <button
            type="button"
            className="stat-card-expand"
            title="Ver transações"
            onClick={() => setDrilldown({ kind: 'income' })}
          >
            <IconChevronDown style={{ transform: 'rotate(-90deg)' }} />
          </button>
        </div>
        <div className="card stat-card" style={{ '--stripe': 'var(--brick)' }}>
          <div className="label">Despesas do mês</div>
          {summaryLoading ? (
            <>
              <Skeleton width={110} height={24} style={{ marginBottom: 6 }} />
              <Skeleton width={140} height={12} />
            </>
          ) : (
            <>
              <div className="value num"><AnimatedNumber value={summary?.despesas_mes ?? 0} /></div>
              <div className="delta">
                Projetado: {fmt(summary?.despesas_projetado ?? summary?.despesas_mes ?? 0)}
              </div>
            </>
          )}
          <button
            type="button"
            className="stat-card-expand"
            title="Ver transações"
            onClick={() => setDrilldown({ kind: 'expense' })}
          >
            <IconChevronDown style={{ transform: 'rotate(-90deg)' }} />
          </button>
        </div>
        <div className="card stat-card" style={{ '--stripe': 'var(--ink-soft)' }}>
          <div className="label">Faturas em aberto</div>
          {summaryLoading ? (
            <>
              <Skeleton width={110} height={24} style={{ marginBottom: 6 }} />
              <Skeleton width={80} height={12} />
            </>
          ) : (
            <>
              <div className="value num"><AnimatedNumber value={summary?.faturas_abertas_total ?? 0} /></div>
              <div className="delta">{summary?.faturas_abertas_qtd ?? 0} faturas</div>
            </>
          )}
          <button
            type="button"
            className="stat-card-expand"
            title="Ver faturas"
            onClick={() => setDrilldown({ kind: 'invoices' })}
          >
            <IconChevronDown style={{ transform: 'rotate(-90deg)' }} />
          </button>
        </div>
      </div>

      <div className="grid grid-2" style={{ marginBottom: 20 }}>
        <div className="card">
          <h3>Gastos por categoria — {monthLabel(period.month).toLowerCase()}</h3>
          {catsLoading &&
            [0, 1, 2, 3].map((i) => (
              <div className="hbar-row" key={i}>
                <div className="hbar-top">
                  <Skeleton width={90} height={12} />
                  <Skeleton width={60} height={12} />
                </div>
                <Skeleton width="100%" height={8} radius={5} />
              </div>
            ))}
          {!catsLoading && categories.length === 0 && <div className="empty-state">Nenhum gasto neste período.</div>}
          {!catsLoading && categories.map((c) => {
            const overBudget = c.budget_amount != null && c.total > c.budget_amount;
            return (
              <div
                className="hbar-row hbar-row-clickable"
                key={c.id}
                role="button"
                tabIndex={0}
                onClick={() => setDrilldown({ kind: 'category', categoryId: c.id, categoryName: c.name })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') setDrilldown({ kind: 'category', categoryId: c.id, categoryName: c.name });
                }}
              >
                <div className="hbar-top">
                  <span className="cat">
                    <span className="catdot" style={{ background: c.color_hex }} />
                    {c.name}
                  </span>
                  <span className="val num" style={overBudget ? { color: 'var(--brick)' } : undefined}>
                    <AnimatedNumber value={c.total} />
                    {c.budget_amount != null && (
                      <span style={{ color: overBudget ? 'var(--brick)' : 'var(--ink-faint)', fontWeight: 400 }}> / {fmt(c.budget_amount)}</span>
                    )}
                  </span>
                </div>
                <div className="hbar-track">
                  {c.budget_amount != null && (
                    <div
                      className="hbar-goal"
                      style={{ width: `${Math.min((c.budget_amount / catMax) * 100, 100)}%`, background: hexToRgba(c.color_hex, 0.25) }}
                    />
                  )}
                  <div
                    className="hbar-fill"
                    style={{ width: `${(c.total / catMax) * 100}%`, background: c.color_hex }}
                  />
                </div>
              </div>
            );
          })}
        </div>
        <div className="card">
          <h3>Saldo por banco</h3>
          {banksLoading &&
            [0, 1, 2].map((i) => (
              <div className="bank-row" key={i}>
                <div className="bank-id">
                  <Skeleton width={8} height={8} radius={2} />
                  <div>
                    <Skeleton width={100} height={13} style={{ marginBottom: 5 }} />
                    <Skeleton width={80} height={11} />
                  </div>
                </div>
                <Skeleton width={70} height={14} />
              </div>
            ))}
          {!banksLoading && (bankData?.banks || []).length === 0 && (
            <div className="empty-state">Nenhum banco cadastrado.</div>
          )}
          {!banksLoading &&
            (bankData?.banks || []).flatMap(({ bank, balances }) =>
              (balances || []).map((b) => (
                <div className="bank-row" key={`${bank.id}-${b.currency}`}>
                  <div className="bank-id">
                    <span className="bank-chip" style={{ background: bank.color_hex }} />
                    <div>
                      <div className="bank-name">{bank.name}</div>
                      <div className="bank-sub">
                        Conta corrente{b.currency !== 'BRL' ? ` · ${b.currency}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="bank-val num">{fmt(b.balance, b.currency)}</div>
                </div>
              ))
            )}
        </div>
      </div>

      <div className="grid grid-2" style={{ marginBottom: 20 }}>
        <div className="card">
          <h3>
            Receitas x Despesas
            <PeriodGranularitySelect value={rdGranularity} onChange={setRdGranularity} />
          </h3>
          {rdLoading ? (
            <Skeleton width="100%" height={180} radius={8} />
          ) : (
            <IncomeExpenseChart
              periods={rdPeriods}
              granularity={rdGranularity}
              selectedPeriod={period}
              onSelectPeriod={(p) => setPeriod(p)}
            />
          )}
        </div>
        <div className="card">
          <h3>
            Evolução do saldo
            <PeriodGranularitySelect value={evoGranularity} onChange={setEvoGranularity} />
          </h3>
          {evoLoading ? (
            <Skeleton width="100%" height={180} radius={8} />
          ) : (
            <BalanceEvolutionChart
              periods={evoPeriods}
              granularity={evoGranularity}
              onSelectPeriod={(p) => setPeriod(p)}
            />
          )}
        </div>
      </div>

      <div className="grid grid-2">
        <div className="card">
          <h3>
            Últimas transações
            <button className="action" onClick={() => setModalOpen(true)}>
              + nova →
            </button>
          </h3>
          {txLoading &&
            [0, 1, 2].map((i) => (
              <div className="tx-row" key={i}>
                <div className="tx-left">
                  <Skeleton width={34} height={34} radius={9} />
                  <div>
                    <Skeleton width={130} height={13} style={{ marginBottom: 5 }} />
                    <Skeleton width={100} height={11} />
                  </div>
                </div>
                <Skeleton width={70} height={14} />
              </div>
            ))}
          {!txLoading && (txData?.transactions || []).length === 0 && (
            <div className="empty-state">Nenhuma transação ainda.</div>
          )}
          {!txLoading &&
            (txData?.transactions || []).map((t) => {
              const pos = t.type === 'income';
              const category = categoryById(t.category_id) || t.category;
              return (
                <div className="tx-row" key={t.id}>
                  <div className="tx-left">
                    <div
                      className="tx-icon"
                      style={{ background: t.is_transfer ? 'var(--bg)' : pos ? 'var(--teal-soft)' : 'var(--bg)' }}
                    >
                      {t.is_transfer ? '🔁' : category?.icon || '📁'}
                    </div>
                    <div>
                      <div className="tx-desc">{t.description}</div>
                      <div className="tx-meta">
                        {t.account?.name} · {fmtDateShort(t.date)}
                      </div>
                    </div>
                  </div>
                  <div className={`tx-val num ${t.is_transfer ? '' : pos ? 'pos' : 'neg'}`}>
                    {fmt(pos ? t.amount : -t.amount, t.account?.currency)}
                  </div>
                </div>
              );
            })}
        </div>
        <div className="card">
          <h3>Faturas próximas</h3>
          {invLoading &&
            [0, 1, 2].map((i) => (
              <div className="fat-row" key={i}>
                <div>
                  <Skeleton width={120} height={13} style={{ marginBottom: 5 }} />
                  <Skeleton width={90} height={11} />
                </div>
                <div style={{ textAlign: 'right' }}>
                  <Skeleton width={70} height={14} style={{ marginBottom: 5 }} />
                  <Skeleton width={50} height={16} radius={20} />
                </div>
              </div>
            ))}
          {!invLoading && invoices.length === 0 && (
            <div className="empty-state">Nenhuma fatura em aberto.</div>
          )}
          {!invLoading && invoices.length > 0 && (
            <div className="fat-list list-scroll-hidden">
              {invoices.map((inv) => {
                const isLate = inv.due_date < localIsoDate();
                return (
                  <div className="fat-row" key={inv.id}>
                    <div>
                      <div className="fat-bank">{inv.bank_name} · cartão</div>
                      <div className="fat-due">vence {fmtDateShort(inv.due_date)}</div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div className="fat-val num">{fmt(inv.outstanding_amount)}</div>
                      <span className={`badge ${isLate ? 'danger' : 'warn'}`}>{isLate ? 'atrasada' : 'aberta'}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <TransactionModal
        open={modalOpen}
        checkingAccounts={checkingAccounts}
        creditCardAccounts={creditCardAccounts}
        investmentAccounts={investmentAccounts}
        expenseCategories={expenseCategories}
        incomeCategories={incomeCategories}
        onClose={() => setModalOpen(false)}
        onCreated={() => {
          setModalOpen(false);
          handleCreated();
        }}
      />

      {drilldown?.kind === 'balance' && (
        <BalanceByBankModal open onClose={() => setDrilldown(null)} />
      )}
      {drilldown?.kind === 'income' && (
        <TransactionsDrilldownModal
          open
          onClose={() => setDrilldown(null)}
          title="Receitas do mês"
          year={period.year}
          month={period.month}
          type="income"
          categoryById={categoryById}
        />
      )}
      {drilldown?.kind === 'expense' && (
        <TransactionsDrilldownModal
          open
          onClose={() => setDrilldown(null)}
          title="Despesas do mês"
          year={period.year}
          month={period.month}
          type="expense"
          categoryById={categoryById}
        />
      )}
      {drilldown?.kind === 'invoices' && (
        <InvoicesDrilldownModal open onClose={() => setDrilldown(null)} />
      )}
      {drilldown?.kind === 'category' && (
        <TransactionsDrilldownModal
          open
          onClose={() => setDrilldown(null)}
          title={drilldown.categoryName}
          year={period.year}
          month={period.month}
          type="expense"
          categoryId={drilldown.categoryId}
          categoryById={categoryById}
        />
      )}
    </div>
  );
}
