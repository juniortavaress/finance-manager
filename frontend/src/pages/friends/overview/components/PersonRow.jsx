import { fmt } from '../../../../utils/format';
import { avatarColors, balanceView, initials } from '../../friendsUi';

/**
 * Linha de uma pessoa com o saldo e o botao de acerto. `size` muda so o
 * avatar (m na visao geral, l na lista de pessoas).
 */
export default function PersonRow({ friend, size = 'm', onOpen, onPay, onReceive }) {
  const view = balanceView(friend.balance);
  const [bg, fg] = avatarColors(friend.id);
  const stop = (fn) => (e) => {
    e.stopPropagation();
    fn(friend);
  };
  return (
    <div className="am-row" onClick={() => onOpen(friend)}>
      <span className={`am-av ${size}`} style={{ background: bg, color: fg }}>
        {initials(friend.name)}
      </span>
      <div className="tx">
        <div className="t1">{friend.name}</div>
        <div className="t2">{friend.email}</div>
      </div>
      <div className="vl" style={{ minWidth: size === 'l' ? 150 : undefined }}>
        <div className="v1" style={{ color: view.color }}>
          {view.state === 'quite' ? 'Quite' : fmt(Math.abs(friend.balance))}
        </div>
        <div className="v2">{view.label}</div>
      </div>
      <div className="acts" style={{ minWidth: size === 'l' ? 170 : 76 }}>
        {view.state === 'deve' && (
          <button type="button" className="am-btn r" onClick={stop(onPay)}>
            Pagar
          </button>
        )}
        {view.state === 'recebe' && (
          <button type="button" className="am-btn r" style={{ color: 'var(--teal)' }} onClick={stop(onReceive)}>
            Acertar
          </button>
        )}
      </div>
    </div>
  );
}
