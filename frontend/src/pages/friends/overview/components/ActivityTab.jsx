// Aba Atividade: feed das últimas movimentações entre amigos e grupos.
// Usado por: pages/friends/overview/FriendsOverview.jsx

import { useState } from 'react';
import { useAuth } from '../../../../shared/auth/AuthContext';
import { fmt, fmtDateShort } from '../../../../shared/utils/format';
import { IconCheck } from '../../../../shared/components/icons/index';

const STEP = 50;

function describe(item, myId) {
  const d = item.data;
  if (item.type === 'settlement') {
    const received = d.receiver_id === myId;
    return {
      acerto: true,
      title: received ? `${d.payer?.name} pagou você` : `Você pagou ${d.receiver?.name}`,
      line: 'Acerto de contas',
      value: (received ? '+ ' : '− ') + fmt(d.amount),
      color: received ? 'var(--teal)' : 'var(--brick)',
      label: received ? 'você recebeu' : 'você pagou',
    };
  }
  const mine = d.participants.find((p) => p.user_id === myId)?.share_amount || 0;
  const iPaid = d.paid_by_id === myId;
  const payerName = iPaid ? 'Você' : d.paid_by?.name;
  return {
    acerto: false,
    title: d.description,
    line: `${payerName} pagou ${fmt(d.total_amount)}`,
    value: iPaid ? '+ ' + fmt(d.total_amount - mine) : '− ' + fmt(mine),
    color: iPaid ? 'var(--teal)' : 'var(--brick)',
    label: iPaid ? 'você emprestou' : 'sua parte',
  };
}

export default function ActivityTab({ activity, onOpenItem }) {
  const { user } = useAuth();
  const [limit, setLimit] = useState(STEP);
  const shown = activity.slice(0, limit);

  if (activity.length === 0) {
    return <div className="am-card"><div className="am-empty">Nenhuma atividade ainda.</div></div>;
  }

  return (
    <div className="am-card">
      {shown.map((item, i) => {
        const d = describe(item, user?.id);
        const date = item.data.date;
        const newDay = i === 0 || shown[i - 1].data.date !== date;
        return (
          <div key={`${item.type}-${item.data.id}`}>
            {newDay && <div className="am-feed-d">{fmtDateShort(date)}</div>}
            <div className="am-row" onClick={() => onOpenItem(item)}>
              {d.acerto && (
                <span className="am-ic ac">
                  <IconCheck />
                </span>
              )}
              {!d.acerto && (
                <span
                  className="am-ic"
                  style={{
                    background: item.data.group_color_hex ? `${item.data.group_color_hex}22` : 'var(--bg)',
                  }}
                >
                  {item.data.group_icon || '🧾'}
                </span>
              )}
              <div className="tx">
                <div className="t1">{d.title}</div>
                <div className="t2">
                  {d.line} · {item.data.group_name || 'Avulsa'}
                </div>
              </div>
              <div className="vl">
                <div className="v1" style={{ color: d.color }}>
                  {d.value}
                </div>
                <div className="v2">{d.label}</div>
              </div>
            </div>
          </div>
        );
      })}
      {activity.length > limit && (
        <div className="am-more">
          <span className="am-mini">
            Mostrando {shown.length} de {activity.length}
          </span>
          <button type="button" className="am-btn" onClick={() => setLimit(limit + STEP)}>
            Ver mais
          </button>
        </div>
      )}
    </div>
  );
}
