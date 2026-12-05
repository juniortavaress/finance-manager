// Aba Atividade do grupo: despesas divididas e acertos de contas, do mais recente ao mais antigo.
// Usado por: pages/friends/group-detail/GroupDetail.jsx

import { useMemo } from 'react';
import FeedList from '../../../../shared/components/lists/FeedList';
import { expenseFeedRow, settlementFeedRow } from '../../../../shared/utils/friends/feedRows';

export default function GroupActivityTab({ expenses, settlements, myId, money, onOpen }) {
  const rows = useMemo(() => {
    const items = [
      ...expenses.map((e) => ({
        at: e.created_at,
        row: expenseFeedRow(e, { myId, format: money, tail: e.category || 'Outros', onClick: () => onOpen(e) }),
      })),
      ...(settlements || [])
        .filter((s) => s.status === 'confirmed' || s.status === 'pending')
        .map((s) => ({
          at: s.created_at,
          row: settlementFeedRow(s, { myId, format: money, tail: s.status === 'pending' ? 'aguardando confirmação' : undefined }),
        })),
    ];
    return items
      .sort((a, b) => (a.row.date === b.row.date ? (a.at < b.at ? 1 : -1) : a.row.date < b.row.date ? 1 : -1))
      .map((i) => i.row);
  }, [expenses, settlements, myId, money, onOpen]);

  return <FeedList rows={rows} empty="Nenhuma atividade nesse grupo ainda." />;
}
