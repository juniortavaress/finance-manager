// Aba Despesas do grupo: lista das despesas divididas.
// Usado por: pages/friends/group-detail/GroupDetail.jsx

import { useState } from 'react';
import { fmtDateShort } from '../../../../shared/utils/format';
import { Avatar } from './parts';

const STEP = 50;

export default function GroupExpensesTab({ expenses, myId, money, nameOf, onOpen }) {
  const [limit, setLimit] = useState(STEP);
  const shown = expenses.slice(0, limit);

  return (
    <div className="am-card">
      {expenses.length === 0 && <div className="am-empty">Nenhuma despesa nesse grupo ainda.</div>}
      {shown.map((e, i) => {
        const mine = e.participants.find((p) => p.user_id === myId)?.share_amount || 0;
        const participates = mine > 0 || e.paid_by_id === myId;
        const effect = e.paid_by_id === myId ? e.total_amount - mine : -mine;
        return (
          <div key={e.id}>
            {(i === 0 || shown[i - 1].date !== e.date) && <div className="am-feed-d">{fmtDateShort(e.date)}</div>}
            <div className="am-row" onClick={() => onOpen(e)}>
              <Avatar person={e.paid_by} />
              <div className="tx">
                <div className="t1">{e.description}</div>
                <div className="t2">
                  {nameOf(e.paid_by_id)} pagou {money(e.total_amount)} · {e.category || 'Outros'}
                </div>
              </div>
              <div className="vl">
                <div
                  className="v1"
                  style={{ color: effect > 0 ? 'var(--teal)' : effect < 0 ? 'var(--brick)' : 'var(--ink-faint)' }}
                >
                  {participates ? money(Math.abs(effect)) : '—'}
                </div>
                <div className="v2">
                  {!participates ? 'não participou' : effect > 0 ? 'você emprestou' : effect < 0 ? 'você deve' : ''}
                </div>
              </div>
            </div>
          </div>
        );
      })}
      {expenses.length > limit && (
        <div className="am-more">
          <span className="am-mini">
            Mostrando {shown.length} de {expenses.length}
          </span>
          <button type="button" className="am-btn" onClick={() => setLimit(limit + STEP)}>
            Ver mais
          </button>
        </div>
      )}
    </div>
  );
}
