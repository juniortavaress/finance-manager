// Aba Despesas do grupo: lista das despesas divididas.
// Usado por: pages/friends/group-detail/GroupDetail.jsx

import { useMemo } from 'react';
import FeedList from '../../../../shared/components/lists/FeedList';
import { expenseFeedRow } from '../../../../shared/utils/friends/feedRows';

export default function GroupExpensesTab({ expenses, myId, money, onOpen }) {
  const rows = useMemo(
    () => expenses.map((e) => expenseFeedRow(e, { myId, format: money, tail: e.category || 'Outros', onClick: () => onOpen(e) })),
    [expenses, myId, money, onOpen]
  );

  return <FeedList rows={rows} empty="Nenhuma despesa nesse grupo ainda." />;
}
