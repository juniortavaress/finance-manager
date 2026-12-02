import { useCallback, useMemo, useState } from 'react';
import { recurringApi } from '../../api/resources';
import { useAuth } from '../../context/AuthContext';
import { useFetch } from '../../hooks/useFetch';
import { useToast } from '../../context/ToastContext';
import { useAccounts } from '../../hooks/resources/useAccounts';
import { useBanks } from '../../hooks/resources/useBanks';
import { useCategories } from '../../hooks/resources/useCategories';
import {
  checkingAccounts as filterChecking,
  creditCardAccounts as filterCreditCard,
  sortBanks,
} from '../../utils/accounts';
import { expenseCategories as filterExpense, incomeCategories as filterIncome } from '../../utils/categories';
import { splitTotals } from '../../utils/currencyTotals';
import { fmt, fmtDateShort } from '../../utils/format';
import { IconPencil, IconBell, IconCheck, IconRepeat, IconSearch } from '../../components/icons';
import RecurringModal from './components/RecurringModal';
import ConfirmDeleteModal from '../../components/modals/ConfirmDeleteModal';
import EmptyState from '../../components/EmptyState';
import Skeleton from '../../components/Skeleton';
import BankStrip from '../Accounts/components/BankStrip';
import FilterBar from '../BankDetail/components/FilterBar';
import { localIsoDate } from '../../utils/date';

function todayIso() {
  return localIsoDate();
}

function parseIso(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function toIso(date) {
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${m}-${d}`;
}

// Soma `months` meses mantendo o dia de `base` (limitado ao último dia do mês).
function addMonthsClamped(base, months) {
  const target = new Date(base.getFullYear(), base.getMonth() + months, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(base.getDate(), lastDay));
  return target;
}

function addDaysIso(iso, days) {
  const d = parseIso(iso);
  d.setDate(d.getDate() + days);
  return toIso(d);
}

/**
 * Próxima data de vencimento/cobrança do recorrente (ISO) ou null se já
 * encerrou. Manuais usam o vencimento corrente (ou o do mês seguinte, se o
 * atual já foi pago); automáticos projetam a próxima ocorrência a partir da
 * data de início, na mesma regra do backend.
 */
function nextDueDate(r, today) {
  if (!r.auto_debit) {
    if (!r.current_due_date) return null;
    return r.paid_at ? toIso(addMonthsClamped(parseIso(r.current_due_date), 1)) : r.current_due_date;
  }

  const start = parseIso(r.start_date);
  const todayDate = parseIso(today);
  let next;
  if (start >= todayDate) {
    next = start;
  } else if (r.frequency === 'weekly') {
    const weeks = Math.ceil(Math.round((todayDate - start) / 86400000) / 7);
    next = new Date(start.getFullYear(), start.getMonth(), start.getDate() + weeks * 7);
  } else {
    const step = r.frequency === 'yearly' ? 12 : 1;
    const elapsed = (todayDate.getFullYear() - start.getFullYear()) * 12 + (todayDate.getMonth() - start.getMonth());
    let k = Math.floor(elapsed / step) * step;
    next = addMonthsClamped(start, k);
    if (next < todayDate) next = addMonthsClamped(start, k + step);
  }

  const iso = toIso(next);
  return r.end_date && iso > r.end_date ? null : iso;
}

const EMPTY_LIST = [];

// Em que aba cada recorrente aparece.
const tabOf = (r) => (r.type === 'income' ? 'entradas' : r.auto_debit ? 'auto' : 'pagar');

// Grupos de cada aba, na ordem em que aparecem.
const GROUPS = {
  pagar: [
    ['atrasadas', 'Atrasadas'],
    ['proximos', 'Próximos 7 dias'],
    ['depois', 'Mais adiante'],
    ['pagas', 'Pagas'],
    ['pausadas', 'Pausadas'],
  ],
  auto: [
    ['proximas', 'Próximas cobranças'],
    ['encerradas', 'Encerradas'],
    ['pausadas', 'Pausadas'],
  ],
  entradas: [
    ['atrasadas', 'Em atraso'],
    ['proximos', 'Próximos 7 dias'],
    ['depois', 'Mais adiante'],
    ['proximas', 'A receber'],
    ['pagas', 'Recebidas'],
    ['encerradas', 'Encerradas'],
    ['pausadas', 'Pausadas'],
  ],
};

const EMPTY_TEXT = {
  pagar: 'Nenhuma cobrança a pagar cadastrada.',
  auto: 'Nenhuma cobrança automática cadastrada.',
  entradas: 'Nenhuma entrada recorrente cadastrada.',
};

function whenText(r, next) {
  if (!r.auto_debit) return r.current_due_date ? `vence em ${fmtDateShort(r.current_due_date)}` : '';
  if (r.frequency === 'weekly') return 'toda semana';
  if (r.frequency === 'yearly') return next ? `todo ano em ${fmtDateShort(next)}` : 'todo ano';
  return `todo dia ${r.day_of_month}`;
}

// Banco e categoria de um recorrente, na linha de baixo do nome.
function RowMeta({ parts }) {
  return (
    <div className="parc-meta parc-meta-line">
      {parts.filter(Boolean).map((p) => (
        <span key={p}>{p}</span>
      ))}
    </div>
  );
}

export default function RecurringTransactions() {
  const { user } = useAuth();
  const { accounts } = useAccounts();
  const { banks } = useBanks();
  const { categories } = useCategories();
  const primaryCurrency = user?.currency_default || 'BRL';
  const categoryById = useCallback((id) => categories.find((c) => c.id === id), [categories]);
  const accountById = useCallback((id) => accounts.find((a) => a.id === id), [accounts]);
  const checkingAccounts = useMemo(() => filterChecking(accounts), [accounts]);
  const creditCardAccounts = useMemo(() => filterCreditCard(accounts), [accounts]);
  const expenseCategories = useMemo(() => filterExpense(categories), [categories]);
  const incomeCategories = useMemo(() => filterIncome(categories), [categories]);
  const { showSuccess, showError } = useToast();
  const [editingRecurring, setEditingRecurring] = useState(null);
  const [payingId, setPayingId] = useState(null);
  const [payingRecurring, setPayingRecurring] = useState(null);
  const [tab, setTab] = useState('pagar');
  const [bankId, setBankId] = useState(null);
  const [search, setSearch] = useState('');
  const [toolsSlot, setToolsSlot] = useState(null);

  const { data: recurringData, reload: reloadRecurring, loading } = useFetch(() => recurringApi.list(), []);
  const recurringList = recurringData?.recurring_transactions || EMPTY_LIST;
  const today = todayIso();
  const weekEnd = addDaysIso(today, 7);

  // Cada recorrente com o banco e a moeda da conta, o proximo vencimento e o grupo em que cai.
  const allItems = useMemo(() => {
    const items = recurringList.map((r) => {
      const account = accountById(r.account_id) || r.account;
      const next = nextDueDate(r, today);
      const isManual = !r.auto_debit;
      const isPaid = isManual && !!r.paid_at;
      const isOverdue = r.active && isManual && !r.paid_at && !!r.current_due_date && r.current_due_date <= today;
      let group;
      if (!r.active) group = 'pausadas';
      else if (isManual) group = isPaid ? 'pagas' : isOverdue ? 'atrasadas' : next && next <= weekEnd ? 'proximos' : 'depois';
      else group = next ? 'proximas' : 'encerradas';
      return {
        r,
        tab: tabOf(r),
        bank: banks.find((b) => b.id === account?.bank_id),
        currency: account?.currency || primaryCurrency,
        category: categoryById(r.category_id) || r.category,
        isCredit: r.payment_method === 'credit',
        isManual,
        isPaid,
        isOverdue,
        next,
        group,
      };
    });
    // Ativos primeiro, pelo proximo vencimento.
    items.sort((a, b) => {
      if (a.r.active !== b.r.active) return a.r.active ? -1 : 1;
      if (a.next === b.next) return 0;
      if (!a.next) return 1;
      if (!b.next) return -1;
      return a.next < b.next ? -1 : 1;
    });
    return items;
  }, [recurringList, accountById, banks, categoryById, primaryCurrency, today, weekEnd]);

  // So' bancos com recorrente entram na faixa, e ela so' aparece havendo mais de um.
  const stripBanks = useMemo(() => {
    const ids = new Set(allItems.map((x) => x.bank?.id).filter(Boolean));
    return sortBanks(banks.filter((b) => ids.has(b.id)));
  }, [allItems, banks]);
  const showStrip = stripBanks.length > 1;
  const activeBankId = showStrip && stripBanks.some((b) => b.id === bankId) ? bankId : null;
  const ofBank = useMemo(() => allItems.filter((x) => !activeBankId || x.bank?.id === activeBankId), [allItems, activeBankId]);

  const term = search.trim().toLowerCase();
  const tabItems = (key) => ofBank.filter((x) => x.tab === key);
  const visible = useMemo(
    () =>
      ofBank.filter(
        (x) =>
          x.tab === tab &&
          (!term || `${x.r.description} ${x.category?.name || ''}`.toLowerCase().includes(term))
      ),
    [ofBank, tab, term]
  );

  // Cards: o que ainda esta ativo em cada aba.
  const totalsOf = (key) =>
    splitTotals(
      tabItems(key)
        .filter((x) => x.r.active)
        .map((x) => ({ currency: x.currency, value: x.r.amount })),
      primaryCurrency
    );
  const activeCount = (key) => tabItems(key).filter((x) => x.r.active).length;
  const overdueCount = tabItems('pagar').filter((x) => x.isOverdue).length;
  const payTotals = totalsOf('pagar');
  const autoTotals = totalsOf('auto');
  const incomeTotals = totalsOf('entradas');
  const stats = [
    {
      key: 'pagar',
      label: 'A pagar por mês',
      stripe: 'var(--brick)',
      value: payTotals.main,
      sub: [`${activeCount('pagar')} cobranças`, payTotals.sub].filter(Boolean).join(' · '),
      alert: overdueCount ? `${overdueCount} ${overdueCount > 1 ? 'atrasadas' : 'atrasada'}` : '',
    },
    {
      key: 'auto',
      label: 'Automáticas',
      stripe: 'var(--gold)',
      value: autoTotals.main,
      sub: [`${activeCount('auto')} ativas`, autoTotals.sub].filter(Boolean).join(' · '),
    },
    {
      key: 'entradas',
      label: 'Entradas por mês',
      stripe: 'var(--teal)',
      value: incomeTotals.main,
      sub: [`${activeCount('entradas')} previstas`, incomeTotals.sub].filter(Boolean).join(' · '),
    },
  ];

  const groups = GROUPS[tab]
    .map(([key, label]) => {
      const items = visible.filter((x) => x.group === key);
      const totals = splitTotals(
        items.map((x) => ({ currency: x.currency, value: x.r.amount })),
        primaryCurrency
      );
      return { key, label, items, total: items.length ? [totals.main, totals.sub].filter(Boolean).join(' + ') : '' };
    })
    .filter((g) => g.items.length > 0);

  async function toggleRecurring(recurring) {
    try {
      await recurringApi.update(recurring.id, { active: !recurring.active });
      showSuccess(recurring.active ? 'Recorrente pausado.' : 'Recorrente ativado.');
      reloadRecurring();
    } catch (err) {
      showError(err.message || 'Não foi possível atualizar o recorrente.');
    }
  }

  async function handleMarkPaid() {
    const recurring = payingRecurring;
    setPayingId(recurring.id);
    try {
      await recurringApi.markPaid(recurring.id);
      showSuccess('Marcado como pago — transação criada.');
      setPayingRecurring(null);
      reloadRecurring();
    } finally {
      setPayingId(null);
    }
  }

  function renderRow({ r, bank, currency, category, isCredit, isManual, isPaid, isOverdue, next }) {
    const metaParts = [
      bank ? `${bank.name}${isCredit ? ' (cartão)' : ''}` : null,
      category?.name,
      whenText(r, next),
    ];
    return (
      <div className={`rec-row${r.active ? '' : ' paused'}`} key={r.id}>
        <span className="parc-icon" style={{ background: isOverdue ? 'var(--brick-soft)' : `${category?.color_hex || '#8B9A97'}22` }}>
          {isOverdue ? <IconBell style={{ width: 16, height: 16, color: 'var(--brick)' }} /> : category?.icon || '📁'}
        </span>
        <div className="rec-info">
          <div className="rec-title">
            <span className="parc-desc">{r.description}</span>
            {isOverdue && <span className="badge warn">atrasado</span>}
            {isPaid && <span className="badge ok">{r.type === 'income' ? 'recebido' : 'pago'}</span>}
          </div>
          <RowMeta parts={metaParts} />
        </div>
        <span className="rec-actions">
          {isManual && !isPaid && r.active && (
            <button
              type="button"
              className="rec-act"
              title={r.type === 'income' ? 'Marcar como recebido' : 'Marcar como pago'}
              aria-label={`Marcar ${r.description} como ${r.type === 'income' ? 'recebido' : 'pago'}`}
              disabled={payingId === r.id}
              onClick={() => setPayingRecurring(r)}
            >
              <IconCheck />
            </button>
          )}
          <button type="button" className="rec-act" title="Editar recorrente" aria-label={`Editar ${r.description}`} onClick={() => setEditingRecurring(r)}>
            <IconPencil />
          </button>
        </span>
        <span className="parc-total num rec-val" style={{ color: r.type === 'income' ? 'var(--teal)' : undefined }}>
          {r.type === 'income' ? '+ ' : ''}
          {fmt(r.amount, currency)}
        </span>
        <button
          type="button"
          className={`mini-toggle${r.active ? '' : ' off'}`}
          role="switch"
          aria-checked={r.active}
          aria-label={r.active ? 'Pausar recorrente' : 'Ativar recorrente'}
          onClick={() => toggleRecurring(r)}
        />
      </div>
    );
  }

  return (
    <div className="screen active">
      <div className="acct-topbar">
        <div className="bank-title">
          <div className="bank-logo acct-all-logo" style={{ width: 56, height: 56 }}>
            <IconRepeat />
          </div>
          <div>
            <h1>Recorrentes</h1>
            <p className="page-sub">Não perca nenhum vencimento.</p>
          </div>
        </div>
        {/* Sem seletor de mes nem "+": novas recorrentes saem do botao flutuante. */}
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
            onClick={() => setTab(s.key)}
          >
            <div className="bank-stat-label">
              {s.label}
              {!loading && s.alert && <span className="bank-stat-alert">{s.alert}</span>}
            </div>
            <div className="bank-stat-value num">{loading ? '—' : s.value}</div>
            <div className="bank-stat-sub">{loading ? '' : s.sub}</div>
          </button>
        ))}
      </div>

      <div className="bank-tabs">
        {[
          ['pagar', 'A pagar'],
          ['auto', 'Automáticas'],
          ['entradas', 'Entradas'],
        ].map(([key, label]) => (
          <button key={key} type="button" className={`bank-tab${tab === key ? ' active' : ''}`} onClick={() => setTab(key)}>
            {label}
            <span className="bank-tab-count num">{tabItems(key).length}</span>
          </button>
        ))}
        <div className="bank-tools" ref={setToolsSlot} />
      </div>
      <FilterBar slot={toolsSlot} search={search} onSearch={setSearch} placeholder="Buscar recorrente..." />

      {loading ? (
        <div className="card">
          {[0, 1, 2].map((i) => (
            <div className="rec-row" key={i}>
              <Skeleton width={36} height={36} radius={9} />
              <div className="rec-info">
                <Skeleton width={120} height={13} style={{ marginBottom: 5 }} />
                <Skeleton width={180} height={11} />
              </div>
              <Skeleton width={70} height={14} />
            </div>
          ))}
        </div>
      ) : groups.length === 0 ? (
        <div className="empty-card">
          <EmptyState
            icon={term ? IconSearch : IconRepeat}
            title={term ? 'Nenhum recorrente encontrado' : EMPTY_TEXT[tab]}
            subtitle={term ? 'Tente outra busca.' : 'Use o + para cadastrar uma recorrente.'}
          />
        </div>
      ) : (
        <div className="card">
          {groups.map(({ key, label, items, total }) => (
            <div className="rec-group" key={key}>
              <div className="rec-group-head">
                <span>{label}</span>
                <span className="num">{total}</span>
              </div>
              {items.map(renderRow)}
            </div>
          ))}
        </div>
      )}

      <RecurringModal
        open={!!editingRecurring}
        recurring={editingRecurring}
        checkingAccounts={checkingAccounts}
        creditCardAccounts={creditCardAccounts}
        expenseCategories={expenseCategories}
        incomeCategories={incomeCategories}
        onClose={() => setEditingRecurring(null)}
        onCreated={() => {
          setEditingRecurring(null);
          reloadRecurring();
        }}
        onDeleted={() => {
          setEditingRecurring(null);
          reloadRecurring();
        }}
      />

      <ConfirmDeleteModal
        open={!!payingRecurring}
        onClose={() => setPayingRecurring(null)}
        onConfirm={handleMarkPaid}
        title="Marcar como pago"
        message="Ao marcar como pago, uma transação é criada nesta conta (ou na fatura aberta, se for cartão) com os dados cadastrados aqui."
        confirmLabel="Marcar como pago"
        confirmingLabel="Confirmando..."
        confirmVariant="primary"
        errorFallback="Não foi possível marcar como pago."
      />
    </div>
  );
}
