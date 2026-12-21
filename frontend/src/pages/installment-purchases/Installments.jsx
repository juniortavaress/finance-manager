// Página Parcelas (/parcelas): compras parceladas, próximas parcelas, adiantar e cancelar.
// Usado por:
//   - app/App.jsx
//   - app/pages.test.jsx

import { useCallback, useMemo, useState } from 'react';
import { installmentsApi } from '../../api/resources';
import { useAuth } from '../../shared/auth/AuthContext';
import { useFetch } from '../../shared/hooks/useFetch';
import { useAccounts } from '../../shared/hooks/resources/useAccounts';
import { useBanks } from '../../shared/hooks/resources/useBanks';
import { useCategories } from '../../shared/hooks/resources/useCategories';
import {
  checkingAccounts as filterChecking,
  creditCardAccounts as filterCreditCard,
  investmentAccounts as filterInvestment,
  sortBanks,
} from '../../shared/utils/accounts';
import { expenseCategories as filterExpense, incomeCategories as filterIncome } from '../../shared/utils/categories';
import { splitTotals } from '../../shared/utils/currencyTotals';
import { localIsoDate } from '../../shared/utils/date';
import { fmt, fmtDateShort, monthLabel, monthLabelFull } from '../../shared/utils/format';
import { IconChevronDown, IconInstallments, IconSearch } from '../../shared/components/icons/index';
import EmptyState from '../../shared/components/feedback/EmptyState';
import BankStrip from '../../shared/components/banks/BankStrip';
import FilterBar from '../accounts-and-banks/components/bank-detail/FilterBar';
import AdvanceInstallmentModal from '../../shared/ui/modals/installments/AdvanceInstallmentModal';
import CancelInstallmentModal from '../../shared/ui/modals/installments/CancelInstallmentModal';
import TransactionModal from '../../shared/ui/modals/transactions/TransactionModal';
import Skeleton from '../../shared/components/feedback/Skeleton';

// Acima disso a barra de progresso deixa de ser uma divisao por parcela.
const MAX_SEGMENTS = 24;

const byInstallment = (a, b) => a.installment_number - b.installment_number;
const monthOf = (isoDate) => isoDate.slice(0, 7);
const monthName = (ym) => `${monthLabelFull(Number(ym.slice(5, 7)))} de ${ym.slice(0, 4)}`;
const monthShort = (ym) => `${monthLabel(Number(ym.slice(5, 7))).toLowerCase()}/${ym.slice(2, 4)}`;

function shiftMonth(ym, delta) {
  const d = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

// Banco e categoria de um parcelamento, na linha de baixo do nome.
function PlanMeta({ bank, category, extra }) {
  return (
    <div className="parc-meta parc-meta-line">
      {bank && <span>{bank.name}</span>}
      {category?.name && <span>{category.name}</span>}
      {extra && <span>{extra}</span>}
    </div>
  );
}

export default function Installments() {
  const { user } = useAuth();
  const { data, loading, reload } = useFetch(() => installmentsApi.list({ status: 'active' }), []);
  const { accounts } = useAccounts();
  const { banks } = useBanks();
  const { categories } = useCategories();
  const primaryCurrency = user?.currency_default || 'BRL';
  const categoryById = useCallback((id) => categories.find((c) => c.id === id), [categories]);
  const checkingAccounts = useMemo(() => filterChecking(accounts), [accounts]);
  const creditCardAccounts = useMemo(() => filterCreditCard(accounts), [accounts]);
  const investmentAccounts = useMemo(() => filterInvestment(accounts), [accounts]);
  const expenseCategories = useMemo(() => filterExpense(categories), [categories]);
  const incomeCategories = useMemo(() => filterIncome(categories), [categories]);
  const [advancePlan, setAdvancePlan] = useState(null);
  const [cancelPlan, setCancelPlan] = useState(null);
  const [expandedPlan, setExpandedPlan] = useState(null);
  const [editingTx, setEditingTx] = useState(null);
  const [tab, setTab] = useState('compras');
  const [bankId, setBankId] = useState(null);
  const [search, setSearch] = useState('');
  const [toolsSlot, setToolsSlot] = useState(null);
  const currentMonth = localIsoDate().slice(0, 7);

  // Cada parcelamento com o banco e a moeda do cartao em que foi feito.
  const allPlans = useMemo(() => {
    return (data?.installment_plans || []).map((p) => {
      const account = accounts.find((a) => a.credit_card?.id === p.credit_card_id);
      const scheduled = p.transactions.filter((t) => t.status === 'scheduled').sort(byInstallment);
      return {
        plan: p,
        bank: banks.find((b) => b.id === account?.bank_id),
        currency: account?.currency || primaryCurrency,
        category: categoryById(p.category_id) || p.category,
        scheduled,
        paid: p.transactions.filter((t) => t.status === 'confirmed').length,
      };
    });
  }, [data, accounts, banks, categoryById, primaryCurrency]);

  // So' bancos com parcelamento entram na faixa, e ela so' aparece havendo mais de um.
  const stripBanks = useMemo(() => {
    const ids = new Set(allPlans.map((x) => x.bank?.id).filter(Boolean));
    return sortBanks(banks.filter((b) => ids.has(b.id)));
  }, [allPlans, banks]);
  const showStrip = stripBanks.length > 1;
  const activeBankId = showStrip && stripBanks.some((b) => b.id === bankId) ? bankId : null;

  const ofBank = useMemo(
    () => allPlans.filter((x) => !activeBankId || x.bank?.id === activeBankId),
    [allPlans, activeBankId]
  );
  const term = search.trim().toLowerCase();
  const visiblePlans = useMemo(
    () =>
      ofBank
        .filter((x) => !term || x.plan.description.toLowerCase().includes(term))
        // Os que terminam primeiro vem primeiro.
        .sort((a, b) => a.scheduled.length - b.scheduled.length),
    [ofBank, term]
  );

  // Cards: comprometido no mes, saldo a parcelar e quantos parcelamentos ativos.
  const monthTotals = splitTotals(
    ofBank.map((x) => ({ currency: x.currency, value: x.plan.installment_amount })),
    primaryCurrency
  );
  const balanceTotals = splitTotals(
    ofBank.flatMap((x) => x.scheduled.map((t) => ({ currency: x.currency, value: t.amount }))),
    primaryCurrency
  );
  const lastEnd = ofBank.reduce((last, x) => {
    const end = x.scheduled.length ? monthOf(x.scheduled[x.scheduled.length - 1].date) : '';
    return end > last ? end : last;
  }, '');
  const stats = [
    {
      key: 'month',
      label: 'Comprometido este mês',
      stripe: 'var(--teal)',
      value: monthTotals.main,
      sub: [`${ofBank.length} parcelas`, monthTotals.sub].filter(Boolean).join(' · '),
      target: 'proximos',
    },
    {
      key: 'balance',
      label: 'Saldo total a parcelar',
      stripe: 'var(--brick)',
      value: balanceTotals.main,
      sub: [`em ${ofBank.length} parcelamentos`, balanceTotals.sub].filter(Boolean).join(' · '),
      target: 'compras',
    },
    {
      key: 'active',
      label: 'Parcelamentos ativos',
      stripe: 'var(--gold)',
      value: String(ofBank.length),
      sub: lastEnd ? `o último termina em ${monthShort(lastEnd)}` : 'nenhum ativo',
      target: 'compras',
    },
  ];

  // Parcelas que faltam, de todos os parcelamentos visiveis, agrupadas por mes.
  const monthGroups = useMemo(() => {
    const groups = new Map();
    visiblePlans.forEach((x) => {
      x.scheduled.forEach((tx) => {
        const ym = monthOf(tx.date);
        if (!groups.has(ym)) groups.set(ym, []);
        groups.get(ym).push({ ...x, tx });
      });
    });
    return [...groups]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([ym, items]) => ({ ym, items: items.sort((a, b) => a.tx.date.localeCompare(b.tx.date)) }));
  }, [visiblePlans]);

  // Doze meses a partir do atual; o que ja venceu e nao foi pago cai no primeiro.
  const bars = useMemo(() => {
    const months = Array.from({ length: 12 }, (_, i) => shiftMonth(currentMonth, i));
    const totals = Object.fromEntries(months.map((ym) => [ym, 0]));
    visiblePlans.forEach((x) => {
      if (x.currency !== primaryCurrency) return;
      x.scheduled.forEach((tx) => {
        const ym = monthOf(tx.date) < currentMonth ? currentMonth : monthOf(tx.date);
        if (ym in totals) totals[ym] += tx.amount;
      });
    });
    const max = Math.max(...Object.values(totals), 1);
    // Sem valor nenhum nao ha grafico; com valor, sao sempre os doze meses, os vazios com a barra no chao.
    return Object.values(totals).some((v) => v > 0)
      ? months.map((ym) => ({ ym, total: totals[ym], height: totals[ym] ? Math.max((totals[ym] / max) * 100, 4) : 1.5 }))
      : [];
  }, [visiblePlans, currentMonth, primaryCurrency]);
  const hasForeign = visiblePlans.some((x) => x.currency !== primaryCurrency);

  const advanceScheduledTxs = advancePlan ? advancePlan.transactions.filter((t) => t.status === 'scheduled').sort(byInstallment) : [];
  const cancelScheduledTxs = cancelPlan ? cancelPlan.transactions.filter((t) => t.status === 'scheduled').sort(byInstallment) : [];

  function renderPlan({ plan: p, bank, currency, category, scheduled, paid }) {
    const remaining = scheduled.length;
    const nextTx = scheduled[0];
    const lastTx = scheduled[remaining - 1];
    const isExpanded = expandedPlan === p.id;
    const allTxs = [...p.transactions].sort(byInstallment);
    const segmented = p.installments_count <= MAX_SEGMENTS;

    return (
      <div className="parc-item" key={p.id}>
        <div className="parc-top">
          <div className="parc-left">
            <div className="parc-icon" style={{ background: `${category?.color_hex || '#8B9A97'}22` }}>
              {category?.icon || '📁'}
            </div>
            <div className="parc-info">
              <div className="parc-desc">{p.description}</div>
              <PlanMeta bank={bank} category={category} />
            </div>
          </div>
          <div className="parc-vals">
            <div className="parc-total num">
              {fmt(p.installment_amount, currency)}
              <span style={{ fontWeight: 400, color: 'var(--ink-faint)' }}>/mês</span>
            </div>
            <div className="parc-count">total {fmt(p.total_amount, currency)}</div>
          </div>
        </div>

        {segmented ? (
          <div className="parc-segments" aria-hidden="true">
            {Array.from({ length: p.installments_count }, (_, i) => (
              <span key={i} className={i < paid ? 'paid' : i === paid ? 'next' : ''} />
            ))}
          </div>
        ) : (
          <div className="parc-track">
            <div className="parc-fill" style={{ width: `${(paid / p.installments_count) * 100}%` }} />
          </div>
        )}
        <div className="parc-foot">
          <span>
            parcela <b>{Math.min(paid + 1, p.installments_count)}</b> de {p.installments_count} · faltam {remaining}
          </span>
          <span>
            {nextTx ? `próxima em ${fmtDateShort(nextTx.date)}` : 'sem parcelas pela frente'}
            {lastTx ? ` · termina em ${monthShort(monthOf(lastTx.date))}` : ''}
          </span>
        </div>

        <div className="parc-actions">
          {remaining > 0 && (
            <>
              <button type="button" className="filter-clear" style={{ color: 'var(--teal)' }} onClick={() => setAdvancePlan(p)}>
                Adiantar parcelas
              </button>
              <button type="button" className="filter-clear" style={{ color: 'var(--brick)' }} onClick={() => setCancelPlan(p)}>
                Cancelar parcelas
              </button>
            </>
          )}
          <button
            type="button"
            className="filter-clear"
            style={{ color: 'var(--ink-soft)', display: 'flex', alignItems: 'center', gap: 4 }}
            aria-expanded={isExpanded}
            onClick={() => setExpandedPlan(isExpanded ? null : p.id)}
          >
            {isExpanded ? 'Ocultar parcelas' : 'Ver parcelas'}
            <IconChevronDown style={{ width: 12, height: 12, transform: isExpanded ? 'rotate(180deg)' : 'none' }} />
          </button>
        </div>

        {isExpanded && (
          <div className="parc-cells">
            {allTxs.map((tx) => {
              const isPaid = tx.status === 'confirmed';
              return (
                <button
                  type="button"
                  key={tx.id}
                  className={`parc-cell${isPaid ? ' paid' : tx.id === nextTx?.id ? ' next' : ''}`}
                  title="Editar parcela"
                  onClick={() => setEditingTx(tx)}
                >
                  <span className="parc-cell-top">
                    <span>
                      {tx.installment_number}/{p.installments_count} · {fmtDateShort(tx.date)}
                    </span>
                    <span>{isPaid ? 'paga' : tx.id === nextTx?.id ? 'próxima' : ''}</span>
                  </span>
                  <span className="num">{fmt(tx.amount, currency)}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="screen active">
      <div className="acct-topbar">
        <div className="bank-title">
          <div className="bank-logo acct-all-logo" style={{ width: 56, height: 56 }}>
            <IconInstallments />
          </div>
          <div>
            <h1>Parcelas</h1>
            <p className="page-sub">Planeje os próximos meses.</p>
          </div>
        </div>
        {/* Sem seletor de mes (a aba de proximos meses ja mostra todos) e sem "+": novas parcelas saem do botao flutuante. */}
        <div className="acct-side acct-side-end">
          {showStrip && <BankStrip banks={stripBanks} selectedId={activeBankId} onSelect={setBankId} />}
        </div>
      </div>

      <div className="bank-stats n3">
        {stats.map((s) => (
          <button
            key={s.key}
            type="button"
            className="bank-stat"
            style={{ borderTopColor: s.stripe }}
            onClick={() => setTab(s.target)}
          >
            <div className="bank-stat-label">{s.label}</div>
            <div className="bank-stat-value num">{loading ? '—' : s.value}</div>
            <div className="bank-stat-sub">{loading ? '' : s.sub}</div>
          </button>
        ))}
      </div>

      <div className="bank-tabs">
        {[
          ['compras', 'Compras', visiblePlans.length],
          ['proximos', 'Próximos meses', null],
        ].map(([key, label, count]) => (
          <button key={key} type="button" className={`bank-tab${tab === key ? ' active' : ''}`} onClick={() => setTab(key)}>
            {label}
            {count !== null && <span className="bank-tab-count num">{count}</span>}
          </button>
        ))}
        <div className="bank-tools" ref={setToolsSlot} />
      </div>
      <FilterBar slot={toolsSlot} search={search} onSearch={setSearch} placeholder="Buscar parcelamento..." />

      {loading ? (
        <div className="card">
          {[0, 1, 2].map((i) => (
            <div className="parc-item" key={i}>
              <div className="parc-top">
                <div className="parc-left">
                  <Skeleton width={36} height={36} radius={9} />
                  <div>
                    <Skeleton width={130} height={13} style={{ marginBottom: 5 }} />
                    <Skeleton width={90} height={11} />
                  </div>
                </div>
                <div className="parc-vals">
                  <Skeleton width={70} height={14} style={{ marginBottom: 5 }} />
                  <Skeleton width={90} height={11} />
                </div>
              </div>
              <Skeleton width="100%" height={6} radius={4} style={{ marginTop: 10 }} />
            </div>
          ))}
        </div>
      ) : visiblePlans.length === 0 ? (
        <div className="empty-card">
          <EmptyState
            icon={term ? IconSearch : IconInstallments}
            title={term ? 'Nenhum parcelamento encontrado' : 'Nenhum parcelamento ativo'}
            subtitle={term ? 'Tente outra busca.' : 'Use o + para cadastrar uma compra parcelada.'}
          />
        </div>
      ) : tab === 'compras' ? (
        <div className="card">{visiblePlans.map(renderPlan)}</div>
      ) : monthGroups.length === 0 ? (
        <div className="empty-card">
          <EmptyState
            icon={term ? IconSearch : IconInstallments}
            title={term ? 'Nenhuma parcela encontrada' : 'Nenhuma parcela pela frente'}
            subtitle={term ? 'Tente outra busca.' : 'As parcelas que faltam pagar aparecem aqui, mês a mês.'}
          />
        </div>
      ) : (
        <>
          {bars.length > 0 && (
            <div className="card parc-chart">
              <h3>Comprometido por mês</h3>
              <div className="parc-bars">
                {bars.map((b) => (
                  <div
                    key={b.ym}
                    className={`parc-bar${b.total ? '' : ' empty'}`}
                    role="img"
                    aria-label={`${monthName(b.ym)}: ${fmt(b.total, primaryCurrency)}`}
                  >
                    <span className="parc-bar-track">
                      <span className="parc-bar-fill" style={{ height: `${b.height}%` }} />
                      {/* A dica fica logo acima da barra do proprio mes. */}
                      <span className="parc-bar-tip" aria-hidden="true" style={{ bottom: `calc(${b.height}% + 8px)` }}>
                        {monthName(b.ym)}: {fmt(b.total, primaryCurrency)}
                      </span>
                    </span>
                    <span className="parc-bar-label">{monthLabel(Number(b.ym.slice(5, 7)))}</span>
                  </div>
                ))}
              </div>
              {hasForeign && <p className="parc-bars-note">Barras na moeda principal; parcelas em outras moedas aparecem só na lista.</p>}
            </div>
          )}

          <div className="card">
            {monthGroups.map(({ ym, items }) => {
              const totals = splitTotals(
                items.map((x) => ({ currency: x.currency, value: x.tx.amount })),
                primaryCurrency
              );
              return (
                <div key={ym}>
                  <div className="parc-month-head">
                    <span>{monthName(ym)}</span>
                    <span className="num">{[totals.main, totals.sub].filter(Boolean).join(' + ')}</span>
                  </div>
                  {items.map(({ plan: p, bank, currency, category, tx }) => (
                    <button type="button" className="parc-month-row" key={tx.id} onClick={() => setEditingTx(tx)} title="Editar parcela">
                      <span className="parc-icon" style={{ background: `${category?.color_hex || '#8B9A97'}22` }}>
                        {category?.icon || '📁'}
                      </span>
                      <span className="parc-month-info">
                        <span className="parc-desc">{p.description}</span>
                        <PlanMeta bank={bank} category={category} extra={`parcela ${tx.installment_number} de ${p.installments_count} · vence ${fmtDateShort(tx.date)}`} />
                      </span>
                      <span className="parc-total num">{fmt(tx.amount, currency)}</span>
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        </>
      )}

      <AdvanceInstallmentModal
        open={!!advancePlan}
        plan={advancePlan}
        scheduledCount={advanceScheduledTxs.length}
        onClose={() => setAdvancePlan(null)}
        onDone={() => {
          setAdvancePlan(null);
          reload();
        }}
      />

      <CancelInstallmentModal
        open={!!cancelPlan}
        plan={cancelPlan}
        scheduledTxs={cancelScheduledTxs}
        onClose={() => setCancelPlan(null)}
        onDone={() => {
          setCancelPlan(null);
          reload();
        }}
      />

      <TransactionModal
        open={!!editingTx}
        transaction={editingTx}
        checkingAccounts={checkingAccounts}
        creditCardAccounts={creditCardAccounts}
        investmentAccounts={investmentAccounts}
        expenseCategories={expenseCategories}
        incomeCategories={incomeCategories}
        onClose={() => setEditingTx(null)}
        onCreated={() => {
          setEditingTx(null);
          reload();
        }}
        onDeleted={() => {
          setEditingTx(null);
          reload();
        }}
      />
    </div>
  );
}
