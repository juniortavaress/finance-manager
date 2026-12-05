// Lista de despesas e acertos agrupada por dia, com "Ver mais" (Atividade, Despesas do grupo e Histórico da pessoa).
// Usado por:
//   - pages/friends/friend-detail/FriendDetail.jsx
//   - pages/friends/group-detail/components/GroupActivityTab.jsx
//   - pages/friends/overview/components/ActivityTab.jsx

import { useState } from 'react';
import { fmtDateShort } from '../../utils/format';
import { IconCheck } from '../icons/index';
import EmptyState from '../feedback/EmptyState';

const STEP = 50;

/** `rows` vem de `expenseFeedRow` / `settlementFeedRow` (shared/utils/friends/feedRows.js). */
export default function FeedList({ rows, empty }) {
  // `empty`: { icon, title, subtitle } mostrado quando nao ha linhas.
  const [limit, setLimit] = useState(STEP);
  const shown = rows.slice(0, limit);

  if (rows.length === 0) {
    return <div className="am-card"><EmptyState icon={empty.icon} title={empty.title} subtitle={empty.subtitle} /></div>;
  }

  return (
    <div className="am-card">
      {shown.map((r, i) => (
        <div key={r.key}>
          {(i === 0 || shown[i - 1].date !== r.date) && <div className="am-feed-d">{fmtDateShort(r.date)}</div>}
          <div className={`am-row${r.onClick ? '' : ' static'}`} onClick={r.onClick}>
            {r.acerto ? (
              <span className="am-ic ac"><IconCheck /></span>
            ) : (
              <span className="am-ic" style={{ background: r.iconBg }}>{r.icon}</span>
            )}
            <div className="tx">
              <div className="t1">{r.title}</div>
              <div className="t2">{r.line}</div>
            </div>
            <div className="vl">
              <div className="v1" style={{ color: r.color }}>{r.value}</div>
              <div className="v2">{r.label}</div>
            </div>
          </div>
        </div>
      ))}
      {rows.length > limit && (
        <div className="am-more">
          <span className="am-mini">Mostrando {shown.length} de {rows.length}</span>
          <button type="button" className="am-btn" onClick={() => setLimit(limit + STEP)}>Ver mais</button>
        </div>
      )}
    </div>
  );
}
