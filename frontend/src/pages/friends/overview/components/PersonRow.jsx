// Linha de uma pessoa (amigo) com o saldo na visão geral de Amigos.
// Usado por: pages/friends/overview/FriendsOverview.jsx

import { fmt } from '../../../../shared/utils/format';
import { avatarColors, initials, personState, personBalances } from '../../../../shared/utils/friends/friendsUi';

/**
 * Linha de uma pessoa: avatar, grupos em comum, um saldo por moeda e as acoes.
 * `full` (aba Pessoas) mostra Cobrar + Acertar; na visao geral so a acao principal.
 */
export default function PersonRow({ friend, size = 'm', full = false, onOpen, onPay, onReceive, onCharge }) {
  const state = personState(friend);
  const balances = personBalances(friend);
  const [bg, fg] = avatarColors(friend.id);
  const stop = (fn) => (e) => {
    e.stopPropagation();
    fn(friend);
  };
  const sub = friend.shared_groups?.length ? friend.shared_groups.join(' · ') : 'Só despesas avulsas';

  return (
    <div className="am-row" onClick={() => onOpen(friend)}>
      <span className={`am-av ${size}`} style={{ background: bg, color: fg }}>
        {initials(friend.name)}
      </span>
      <div className="tx">
        <div className="t1">{friend.name}</div>
        <div className="t2">{sub}</div>
      </div>
      <div className="vl" style={{ minWidth: full ? 150 : undefined }}>
        {balances.length === 0 && (
          <>
            <div className="v1" style={{ color: 'var(--ink-faint)' }}>Quite</div>
            <div className="v2">nada pendente</div>
          </>
        )}
        {balances.map((b) => (
          <div key={b.currency}>
            <div className="v1" style={{ color: b.amount > 0 ? 'var(--teal)' : 'var(--brick)' }}>
              {fmt(Math.abs(b.amount), b.currency)}
            </div>
            <div className="v2">{b.amount > 0 ? 'te deve' : 'você deve'}</div>
          </div>
        ))}
      </div>
      <div className="acts" style={{ minWidth: full ? 170 : 76 }}>
        {state === 'recebe' && (
          <button type="button" className="am-btn g" onClick={stop(onCharge)}>
            Cobrar
          </button>
        )}
        {state === 'deve' && (
          <button type="button" className="am-btn r" onClick={stop(onPay)}>
            Pagar
          </button>
        )}
        {full && state === 'recebe' && (
          <button type="button" className="am-btn" onClick={stop(onReceive)}>
            Acertar
          </button>
        )}
      </div>
    </div>
  );
}
