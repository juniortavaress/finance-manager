// Monta as linhas das listas de despesas e acertos de Amigos (mesmo texto, valor e cor em todas).
// Usado por:
//   - pages/friends/friend-detail/FriendDetail.jsx
//   - pages/friends/group-detail/components/GroupExpensesTab.jsx
//   - pages/friends/overview/components/ActivityTab.jsx

import { fmt } from '../format';

const firstName = (person) => (person?.name || '').split(' ')[0];

/** Efeito de uma despesa no meu saldo: positivo = emprestei, negativo = devo. */
export function myEffect(expense, myId) {
  const mine = expense.participants.find((p) => String(p.user_id) === String(myId))?.share_amount || 0;
  return String(expense.paid_by_id) === String(myId) ? expense.total_amount - mine : -mine;
}

/** Linha de despesa. `tail` e' o ultimo trecho do subtitulo (grupo, categoria...). */
export function expenseFeedRow(expense, { myId, format = fmt, tail, onClick }) {
  const effect = myEffect(expense, myId);
  const paidByMe = String(expense.paid_by_id) === String(myId);
  const participates = paidByMe || expense.participants.some((p) => String(p.user_id) === String(myId) && p.share_amount > 0);
  const payer = paidByMe ? 'Você' : firstName(expense.paid_by);
  return {
    key: `e-${expense.id}`,
    date: expense.date,
    onClick,
    icon: expense.group_icon || '🧾',
    iconBg: expense.group_color_hex ? `${expense.group_color_hex}22` : 'var(--bg)',
    title: expense.description,
    line: [`${payer} pagou ${format(expense.total_amount)}`, tail].filter(Boolean).join(' · '),
    value: participates && effect !== 0 ? format(Math.abs(effect)) : '—',
    color: effect > 0 ? 'var(--teal)' : effect < 0 ? 'var(--brick)' : 'var(--ink-faint)',
    label: !participates ? 'não participou' : effect > 0 ? 'você emprestou' : effect < 0 ? 'você deve' : '',
  };
}

/** Linha de acerto de contas. */
export function settlementFeedRow(settlement, { myId, format = fmt, tail, onClick }) {
  const received = String(settlement.receiver_id) === String(myId);
  return {
    key: `s-${settlement.id}`,
    date: settlement.date,
    onClick,
    acerto: true,
    title: received ? `${firstName(settlement.payer)} pagou você` : `Você pagou ${firstName(settlement.receiver)}`,
    line: ['Acerto de contas', tail].filter(Boolean).join(' · '),
    value: format(settlement.amount),
    color: received ? 'var(--teal)' : 'var(--ink-faint)',
    label: received ? 'você recebeu' : 'você pagou',
  };
}
