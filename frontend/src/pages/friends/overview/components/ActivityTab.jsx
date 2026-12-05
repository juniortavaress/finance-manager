// Aba Atividade: feed das últimas movimentações entre amigos e grupos.
// Usado por: pages/friends/overview/FriendsOverview.jsx

import { useMemo } from 'react';
import { useAuth } from '../../../../shared/auth/AuthContext';
import { IconClock } from '../../../../shared/components/icons/index';
import FeedList from '../../../../shared/components/lists/FeedList';
import { expenseFeedRow, settlementFeedRow } from '../../../../shared/utils/friends/feedRows';

export default function ActivityTab({ activity, onOpenItem }) {
  const { user } = useAuth();
  const rows = useMemo(
    () =>
      activity.map((item) => {
        const opts = { myId: user?.id, tail: item.data.group_name || 'Avulsa', onClick: () => onOpenItem(item) };
        return item.type === 'settlement' ? settlementFeedRow(item.data, opts) : expenseFeedRow(item.data, opts);
      }),
    [activity, user, onOpenItem]
  );

  return <FeedList rows={rows} empty={{ icon: IconClock, title: 'Nenhuma atividade ainda', subtitle: 'Despesas e acertos com amigos e grupos aparecem aqui.' }} />;
}
