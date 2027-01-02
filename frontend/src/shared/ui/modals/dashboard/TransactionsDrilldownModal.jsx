// Modal com as transações que compõem um total do dashboard (receitas, despesas...).
// Usado por:
//   - pages/dashboard/components/MonthView.jsx
//   - pages/dashboard/components/YearView.jsx

import { transactionsApi, dashboardApi, quotesApi } from '../../../../api/resources';
import { useFetch } from '../../../hooks/useFetch';
import { fmt, fmtDateShort } from '../../../utils/format';
import ModalBase from '../ModalBase';
import Skeleton from '../../../components/feedback/Skeleton';
import { localIsoDate, toLocalIso } from '../../../utils/date';
import FactGrid from '../../../components/lists/FactGrid';
import EmptyState from '../../../components/feedback/EmptyState';
import { IconSwap } from '../../../components/icons/index';

function lastDayIso(year, month) {
  return toLocalIso(new Date(year, month, 0));
}

/** Sem `month`, a categoria mostra o ano inteiro. `facts`: resumo mostrado acima da lista. */
export default function TransactionsDrilldownModal({ open, onClose, title, year, month, type, categoryId, facts, categoryById = () => undefined }) {
  const isMonthlyExpenseCard = type === 'expense' && !categoryId;
  const { data, initialLoading } = useFetch(
    () =>
      isMonthlyExpenseCard
        ? dashboardApi.expenseBreakdown(year, month)
        : transactionsApi.listAll({
            date_from: `${year}-${String(month || 1).padStart(2, '0')}-01`,
            // O total do ano vai so' ate hoje, sem as parcelas que ainda vao cair.
            date_to: month || lastDayIso(year, 12) < localIsoDate() ? lastDayIso(year, month || 12) : localIsoDate(),
            type,
            category_id: categoryId || undefined,
            account_type: categoryId ? undefined : 'checking',
            is_invoice_payment: false,
            is_transfer: false,
            status: 'confirmed',
          }),
    [year, month, type, categoryId]
  );
  const { data: quotesData } = useFetch(() => quotesApi.list(), []);
  const pos = type === 'income';

  const rateByCurrency = {};
  (quotesData?.quotes || []).forEach((q) => {
    rateByCurrency[q.currency] = q.brl_rate;
  });

  // Cada item guarda o valor na moeda original e o equivalente em BRL (o
  // backend já manda `amount_brl` no detalhe de despesas; nos demais usamos a
  // cotação atual), pra mostrar "€ 35,19" com a conversão ao lado e somar tudo em BRL.
  function toItemAmounts(amount, currency, amountBrl) {
    const cur = currency || 'BRL';
    const rate = cur === 'BRL' ? 1 : rateByCurrency[cur];
    return { amount, currency: cur, amountBrl: amountBrl ?? (rate ? amount * rate : amount) };
  }

  let items;
  if (isMonthlyExpenseCard) {
    const today = localIsoDate();
    const txItems = (data?.transactions || []).map((t) => {
      const category = categoryById(t.category_id) || t.category;
      return {
        key: `tx-${t.id}`,
        date: t.date,
        icon: category?.icon || '📁',
        desc: t.description,
        meta: `${t.account?.name} · ${fmtDateShort(t.date)}`,
        ...toItemAmounts(t.amount, t.currency || t.account?.currency, t.amount_brl),
        scheduled: false,
      };
    });
    const invoiceItems = (data?.invoices || []).map((inv) => ({
      key: `inv-${inv.id}`,
      date: inv.closing_date,
      icon: '💳',
      desc: `${inv.bank_name} · cartão`,
      meta: `${inv.closing_date > today ? 'fecha' : 'fechou'} ${fmtDateShort(inv.closing_date)}`,
      ...toItemAmounts(inv.total_amount, inv.currency, inv.amount_brl),
      scheduled: false,
    }));
    const scheduledItems = (data?.scheduled || []).map((s) => ({
      key: `sch-${s.id}`,
      date: s.due_date,
      icon: s.category?.icon || '📁',
      desc: s.description,
      meta: `vence ${fmtDateShort(s.due_date)}`,
      ...toItemAmounts(s.amount, s.currency, s.amount_brl),
      scheduled: true,
    }));
    // Faturas (o maior bloco) no topo, depois os gastos do mais recente ao mais
    // antigo e, por ultimo, os programados a partir do que vence primeiro.
    const newestFirst = (a, b) => (a.date < b.date ? 1 : -1);
    items = [
      ...invoiceItems.sort(newestFirst),
      ...txItems.sort(newestFirst),
      ...scheduledItems.sort((a, b) => (a.date < b.date ? -1 : 1)),
    ];
  } else {
    items = (data?.transactions || []).map((t) => {
      const category = categoryById(t.category_id) || t.category;
      return {
        key: `tx-${t.id}`,
        date: t.date,
        icon: category?.icon || '📁',
        desc: t.description,
        meta: `${t.account?.name} · ${fmtDateShort(t.date)}`,
        ...toItemAmounts(t.amount, t.account?.currency),
        scheduled: false,
      };
    });
  }

  const scheduledTotal = items.filter((i) => i.scheduled).reduce((sum, i) => sum + i.amountBrl, 0);
  const grandTotal = items.reduce((sum, i) => sum + i.amountBrl, 0);

  return (
    <ModalBase open={open} onClose={onClose} title={title} size="lg" scroll footer={
 scheduledTotal > 0 && !initialLoading ? (
          <div className="tx-total-row">
            <span className="tx-total-label">Total com programados</span>
            <span className="num tx-total-value">{fmt(grandTotal)}</span>
          </div>
        ) : null
    }>
          <FactGrid facts={facts} />
          {initialLoading &&
            [0, 1, 2, 3, 4].map((i) => (
              <div className="tx-row" key={i}>
                <div className="tx-left">
                  <Skeleton width={34} height={34} radius={8} />
                  <div>
                    <Skeleton width={140} height={13} style={{ marginBottom: 6 }} />
                    <Skeleton width={90} height={11} />
                  </div>
                </div>
                <Skeleton width={70} height={14} />
              </div>
            ))}
          {!initialLoading && items.length === 0 && (
            <div className="empty-card"><EmptyState icon={IconSwap} title="Nenhuma transação neste período" /></div>
          )}
          {!initialLoading &&
            items.map((item) => (
              <div className="tx-row" key={item.key}>
                <div className="tx-left">
                  <div className="tx-icon" style={{ background: item.scheduled ? 'var(--bg)' : pos ? 'var(--teal-soft)' : 'var(--bg)' }}>
                    {item.icon}
                  </div>
                  <div>
                    <div className="tx-desc">{item.desc}</div>
                    <div className="tx-meta">{item.meta}</div>
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div
                    className={`tx-val num ${item.scheduled ? '' : pos ? 'pos' : 'neg'}`}
                    style={item.scheduled ? { color: 'var(--ink-faint)' } : undefined}
                  >
                    {item.scheduled ? fmt(item.amount, item.currency) : fmt(pos ? item.amount : -item.amount, item.currency)}
                  </div>
                  {item.currency !== 'BRL' && (
                    <div className="num" style={{ fontSize: 11.5, color: 'var(--ink-faint)' }}>
                      ≈ {fmt(item.amountBrl, 'BRL')}
                    </div>
                  )}
                </div>
              </div>
            ))}
    </ModalBase>
  );
}
