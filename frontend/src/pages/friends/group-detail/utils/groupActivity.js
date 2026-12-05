// Monta a atividade do grupo (despesas + acertos) em ciclos: cada acerto que zera tudo fecha um ciclo.
// Usado por: pages/friends/group-detail/GroupDetail.jsx

import { expenseFeedRow, settlementFeedRow } from '../../../../shared/utils/friends/feedRows';

const newestFirst = (a, b) => (a.row.date === b.row.date ? (a.at < b.at ? 1 : -1) : a.row.date < b.row.date ? 1 : -1);

/** Devolve { current, cycles }: linhas do ciclo atual e uma lista de ciclos anteriores (do mais recente ao mais antigo), cada um com suas linhas. */
export function groupActivity({ expenses, settlements, myId, money, onOpen }) {
  const events = [
    ...expenses.map((e) => ({
      at: e.created_at,
      kind: 'expense',
      data: e,
      row: expenseFeedRow(e, { myId, format: money, tail: e.category || 'Outros', onClick: () => onOpen(e) }),
    })),
    ...(settlements || [])
      .filter((s) => s.status === 'confirmed' || s.status === 'pending')
      .map((s) => ({
        at: s.created_at,
        kind: 'settlement',
        data: s,
        row: settlementFeedRow(s, { myId, format: money, tail: s.status === 'pending' ? 'aguardando confirmação' : undefined }),
      })),
  ].sort((a, b) => (a.at === b.at ? (a.kind === 'expense' ? -1 : 1) : a.at < b.at ? -1 : 1));

  // Na ordem em que aconteceram: todo acerto confirmado que deixa todo mundo quite fecha um ciclo.
  const net = {};
  const add = (id, v) => (net[id] = (net[id] || 0) + v);
  const cycles = [];
  let start = 0;
  events.forEach((ev, i) => {
    if (ev.kind === 'expense') {
      ev.data.payers.forEach((p) => add(p.user_id, p.amount));
      ev.data.participants.forEach((p) => add(p.user_id, -p.share_amount));
    } else if (ev.data.status === 'confirmed') {
      add(ev.data.payer_id, ev.data.amount);
      add(ev.data.receiver_id, -ev.data.amount);
      if (Object.values(net).every((v) => Math.abs(v) < 0.005)) {
        cycles.unshift(events.slice(start, i + 1).sort(newestFirst).map((x) => x.row));
        start = i + 1;
      }
    }
  });

  return { current: events.slice(start).sort(newestFirst).map((x) => x.row), cycles };
}
