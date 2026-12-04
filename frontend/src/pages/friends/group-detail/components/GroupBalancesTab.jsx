// Aba Saldos do grupo: quem deve a quem e sugestões de acerto.
// Usado por: pages/friends/group-detail/GroupDetail.jsx

import { Arrow, Avatar } from './parts';

export default function GroupBalancesTab({ transfers, myTransfers, members, expenses, myId, money, nameOf, userOf, onPay, onCharge }) {
  const ordered = [...myTransfers, ...transfers.filter((t) => !myTransfers.includes(t))];
  const stats = members.map((m) => ({
    ...m,
    paid: expenses.filter((e) => e.paid_by_id === m.user_id).reduce((s, e) => s + e.total_amount, 0),
    consumed: expenses.reduce((s, e) => s + (e.participants.find((x) => x.user_id === m.user_id)?.share_amount || 0), 0),
  }));

  return (
    <div className="am-two" style={{ gridTemplateColumns: '1.35fr 1fr' }}>
      <div className="am-card">
        <div className="am-card-h">
          <h3>Quem paga a quem</h3>
          <span className="am-tag v">
            {transfers.length} {transfers.length === 1 ? 'transferência' : 'transferências'}
          </span>
        </div>
        {transfers.length === 0 && <div className="am-empty">Tudo acertado neste grupo.</div>}
        {ordered.map((t) => {
          const iPay = t.from_user_id === myId;
          const iReceive = t.to_user_id === myId;
          return (
            <div className="am-row static" key={`${t.from_user_id}-${t.to_user_id}`}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                <Avatar person={userOf(t.from_user_id)} />
                <Arrow />
                <Avatar person={userOf(t.to_user_id)} />
              </span>
              <div className="tx">
                <div className="t1" style={{ fontWeight: 400 }}>
                  <b style={{ fontWeight: 600 }}>{nameOf(t.from_user_id)}</b> paga a{' '}
                  <b style={{ fontWeight: 600 }}>{nameOf(t.to_user_id)}</b>
                </div>
              </div>
              <span
                className="am-mono"
                style={{ fontWeight: 600, fontSize: 14, color: iPay ? 'var(--brick)' : iReceive ? 'var(--teal)' : 'var(--ink-soft)' }}
              >
                {money(t.amount)}
              </span>
              <span style={{ width: 76, display: 'flex', justifyContent: 'flex-end' }}>
                {iPay && (
                  <button type="button" className="am-btn r" onClick={() => onPay(t)}>
                    Pagar
                  </button>
                )}
                {iReceive && (
                  <button type="button" className="am-btn g" onClick={() => onCharge(t)}>
                    Cobrar
                  </button>
                )}
              </span>
            </div>
          );
        })}
      </div>

      <div className="am-card">
        <div className="am-card-h">
          <h3>Saldo de cada pessoa</h3>
        </div>
        {stats.map((m) => (
          <div className="am-row static" key={m.id}>
            <Avatar person={m.user} />
            <div className="tx">
              <div className="t1">{m.user_id === myId ? 'Você' : m.user?.name}</div>
              <div className="t2" style={{ whiteSpace: 'normal' }}>
                pagou {money(m.paid)}
                <br />
                consumiu {money(m.consumed)}
              </div>
            </div>
            <div className="vl">
              <div
                className="v1"
                style={{ color: m.balance > 0 ? 'var(--teal)' : m.balance < 0 ? 'var(--brick)' : 'var(--ink-faint)' }}
              >
                {m.balance === 0 ? 'Quite' : money(Math.abs(m.balance))}
              </div>
              <div className="v2">{m.balance > 0 ? 'a receber' : m.balance < 0 ? 'deve' : ''}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
