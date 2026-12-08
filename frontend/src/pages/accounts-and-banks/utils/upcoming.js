// Calcula as próximas ocorrências dos recorrentes de uma conta, que o servidor ainda não criou.
// Usado por:
//   - pages/accounts-and-banks/components/bank-detail/BankCardTab.jsx
//   - pages/accounts-and-banks/components/bank-detail/BankTransactionsTab.jsx

// Ocorrencias futuras dos recorrentes de uma conta. O servidor so' cria o
// lancamento quando a data chega (e o manual, quando e' marcado como pago),
// entao o que ainda vai vencer e' calculado aqui, sem gravar nada.

const pad = (n) => String(n).padStart(2, '0');
const toIso = (year, month, day) => `${year}-${pad(month)}-${pad(day)}`;
const lastDay = (year, month) => new Date(year, month, 0).getDate();

// Mesma regra do servidor: soma meses limitando o dia ao fim do mes.
function addMonths(iso, months) {
  const [year, month, day] = iso.split('-').map(Number);
  const total = month - 1 + months;
  const y = year + Math.floor(total / 12);
  const m = (total % 12) + 1;
  return toIso(y, m, Math.min(day, lastDay(y, m)));
}

function addDays(iso, days) {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(year, month - 1, day + days);
  return toIso(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

const NEXT = {
  weekly: (date) => addDays(date, 7),
  monthly: (date) => addMonths(date, 1),
  yearly: (date) => addMonths(date, 12),
};

// Lancamento automatico: as datas da frequencia que ainda estao por vir.
function automaticDates(recurring, month, today) {
  const next = NEXT[recurring.frequency];
  if (!next) return [];
  const dates = [];
  for (let date = recurring.start_date; date.slice(0, 7) <= month; date = next(date)) {
    if (recurring.end_date && date > recurring.end_date) break;
    if (date.startsWith(month) && date > today) dates.push(date);
  }
  return dates;
}

// Lancamento manual (mensal): o vencimento em aberto, mesmo atrasado, e os dos
// meses seguintes. Um atrasado de meses anteriores tambem aparece no mes atual,
// para nao ficar escondido sem poder ser pago.
function manualDates(recurring, month, today) {
  const due = recurring.current_due_date;
  const currentMonth = today.slice(0, 7);
  if (due && !recurring.paid_at && due.slice(0, 7) < currentMonth && month === currentMonth) return [due];
  if (!due || month < due.slice(0, 7)) return [];
  if (month === due.slice(0, 7)) return recurring.paid_at ? [] : [due];
  const [year, monthNumber] = month.split('-').map(Number);
  return [toIso(year, monthNumber, Math.min(recurring.day_of_month, lastDay(year, monthNumber)))];
}

// Mesma regra do servidor: compra depois do fechamento cai na fatura seguinte.
function invoiceMonthOf(date, closingDay) {
  return Number(date.slice(8, 10)) > closingDay ? addMonths(`${date.slice(0, 7)}-01`, 1).slice(0, 7) : date.slice(0, 7);
}

/** Recorrentes no cartao que ainda vao cair na fatura de `invoiceMonth` ('AAAA-MM'). */
export function upcomingCardOccurrences(recurrings, { accountId, invoiceMonth, closingDay, today }) {
  return recurrings
    .filter((r) => r.active && r.account_id === accountId && r.payment_method === 'credit' && NEXT[r.frequency])
    .flatMap((r) => {
      const dates = [];
      for (let date = r.start_date; date.slice(0, 7) <= invoiceMonth; date = NEXT[r.frequency](date)) {
        if (r.end_date && date > r.end_date) break;
        if (date > today && invoiceMonthOf(date, closingDay) === invoiceMonth) dates.push(date);
      }
      return dates.map((date) => ({
        id: `previsto-${r.id}-${date}`,
        description: r.description,
        amount: r.amount,
        type: r.type,
        date,
        category: r.category,
        category_id: r.category_id,
        note: 'recorrente',
        recurringId: r.id,
      }));
    });
}

/** Linhas previstas ('AAAA-MM') no formato de uma transacao. */
export function upcomingOccurrences(recurrings, { accountId, month, today }) {
  return recurrings
    .filter((r) => r.active && r.account_id === accountId && r.payment_method !== 'credit')
    .flatMap((r) => {
      const dates = r.auto_debit ? automaticDates(r, month, today) : manualDates(r, month, today);
      return dates.map((date) => ({
        id: `previsto-${r.id}-${date}`,
        description: r.description,
        amount: r.amount,
        type: r.type,
        date,
        category: r.category,
        category_id: r.category_id,
        note: 'recorrente',
        recurringId: r.id,
        // So' o vencimento em aberto de um manual pode ser marcado como pago
        // (mesma regra da tela de Recorrentes).
        payable: !r.auto_debit && !r.paid_at && date === r.current_due_date,
        overdue: !r.auto_debit && date <= today,
      }));
    });
}
