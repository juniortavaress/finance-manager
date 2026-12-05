// Aba Saldos do grupo: quem deve a quem e sugestões de acerto.
// Usado por: pages/friends/group-detail/GroupDetail.jsx

import { Arrow, Avatar } from './parts';

export default function GroupBalancesTab({ transfers, myTransfers, members, expenses, settlements, myId, money, nameOf, userOf, onPay }) {
  const ordered = [...myTransfers, ...transfers.filter((t) => !myTransfers.includes(t))];
  // A coluna do botao "Pagar" so existe se algum acerto for seu; senao sobraria um vazio ao lado do valor.
  const hasPay = transfers.some((t) => t.from_user_id === myId);
  // Mesma conta do saldo: o que adiantou (todos os pagadores da despesa) - o que consumiu
  // + acertos ja confirmados (quem pagou um acerto entra positivo; quem recebeu, negativo).
  const confirmed = (settlements || []).filter((s) => s.status === 'confirmed');
  const stats = members.map((m) => ({
    ...m,
    paid: expenses.reduce((s, e) => s + (e.payers || []).filter((p) => p.user_id === m.user_id).reduce((a, p) => a + p.amount, 0), 0),
    consumed: expenses.reduce((s, e) => s + (e.participants.find((x) => x.user_id === m.user_id)?.share_amount || 0), 0),
    settled:
      confirmed.filter((s) => s.payer_id === m.user_id).reduce((a, s) => a + s.amount, 0) -
      confirmed.filter((s) => s.receiver_id === m.user_id).reduce((a, s) => a + s.amount, 0),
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
                style={{ fontWeight: 600, fontSize: 14, color: iPay ? 'var(--brick)' : t.to_user_id === myId ? 'var(--teal)' : 'var(--ink-soft)' }}
              >
                {money(t.amount)}
              </span>
              {hasPay && (
                <span style={{ width: 76, display: 'flex', justifyContent: 'flex-end' }}>
                  {iPay && (
                    <button type="button" className="am-btn r" onClick={() => onPay(t)}>
                      Pagar
                    </button>
                  )}
                </span>
              )}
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
                {Math.abs(m.settled) >= 0.005 && (
                  <>
                    <br />
                    {m.settled > 0 ? 'acertou' : 'recebeu em acertos'} {money(Math.abs(m.settled))}
                  </>
                )}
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
