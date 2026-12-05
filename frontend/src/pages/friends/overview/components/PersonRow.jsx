// Linha de uma pessoa (amigo) com o saldo na visão geral de Amigos.
// Usado por: pages/friends/overview/FriendsOverview.jsx

import RowMenu from '../../../../shared/components/lists/RowMenu';
import { fmt } from '../../../../shared/utils/format';
import { avatarColors, initials, personState, personBalances } from '../../../../shared/utils/friends/friendsUi';

/**
 * Linha de uma pessoa: avatar, grupos em comum, um saldo por moeda e as acoes.
 * As acoes (Cobrar/Acertar ou Pagar) ficam no menu de tres pontinhos.
 */
export default function PersonRow({ friend, size = 'm', full = false, onOpen, onPay, onReceive, onCharge }) {
  const state = personState(friend);
  const balances = personBalances(friend);
  const [bg, fg] = avatarColors(friend.id);
  const menu = [];
  if (state === 'recebe') {
    menu.push({ key: 'charge', label: 'Cobrar', onSelect: () => onCharge(friend) });
    menu.push({ key: 'receive', label: 'Acertar', onSelect: () => onReceive(friend) });
  } else if (state === 'deve') {
    menu.push({ key: 'pay', label: 'Pagar', onSelect: () => onPay(friend) });
  }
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
      <div className="acts" style={{ minWidth: 32 }}>
        {menu.length > 0 && <RowMenu items={menu} label={`Ações com ${friend.name}`} />}
      </div>
    </div>
  );
}
