// Aba Atividade do grupo: despesas divididas e acertos de contas (ciclos anteriores abrem um por vez).
// Usado por: pages/friends/group-detail/GroupDetail.jsx

import { IconCheck, IconClock } from '../../../../shared/components/icons/index';
import FeedList from '../../../../shared/components/lists/FeedList';

export default function GroupActivityTab({ current, cycles, shownCycles }) {
  const rows = [...current, ...cycles.slice(0, shownCycles).flat()];
  const empty =
    cycles.length > 0
      ? { icon: IconCheck, title: 'Tudo acertado por aqui', subtitle: 'Novas despesas aparecem nesta lista.' }
      : { icon: IconClock, title: 'Nenhuma atividade nesse grupo ainda', subtitle: 'Despesas e acertos do grupo aparecem aqui.' };
  return <FeedList rows={rows} empty={empty} />;
}
