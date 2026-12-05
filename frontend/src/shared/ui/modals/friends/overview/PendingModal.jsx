// Modal com as pendências: pedidos de amizade, cobranças e acertos a confirmar.
// Usado por: pages/friends/overview/FriendsOverview.jsx

import ModalBase from '../../ModalBase';
import { IconCheck, IconUser } from '../../../../components/icons/index';
import EmptyState from '../../../../components/feedback/EmptyState';
import { fmt } from '../../../../utils/format';

/**
 * Tudo o que espera uma resposta sua em Amigos: pedidos de amizade e
 * pagamentos para vincular a uma conta. Os cards de pagamento chegam por
 * `children`, ja montados pela pagina.
 */
export default function PendingModal({
  open,
  onClose,
  requests,
  onAccept,
  onReject,
  charges = { received: [], reminders: [] },
  onDismissCharge,
  onChargeAgain,
  confirmations = [],
  onConfirmSettlement,
  onContestSettlement,
  children,
  empty,
}) {
  return (
    <ModalBase open={open} onClose={onClose} title="Pendências">
      {requests.map((r) => (
        <div className="am-pr" key={r.id}>
          <span className="am-pr-i">
            <IconUser />
          </span>
          <div className="tx">
            {r.requester.name} quer ser seu amigo
            <small>Pedido de amizade</small>
          </div>
          <button type="button" className="am-btn p" onClick={() => onAccept(r.id)}>
            Aceitar
          </button>
          <button type="button" className="am-btn" onClick={() => onReject(r.id)}>
            Recusar
          </button>
        </div>
      ))}
      {charges.received.map((c) => (
        <div className="am-pr" key={c.id}>
          <span className="am-pr-i">
            <IconUser />
          </span>
          <div className="tx">
            {c.creditor?.name} te cobrou {fmt(c.amount)}
            <small style={{ whiteSpace: 'pre-line' }}>{c.message}</small>
          </div>
          <button type="button" className="am-btn" onClick={() => onDismissCharge(c.id)}>
            Dispensar
          </button>
        </div>
      ))}
      {charges.reminders.map((c) => (
        <div className="am-pr" key={c.id}>
          <span className="am-pr-i">
            <IconUser />
          </span>
          <div className="tx">
            {c.debtor?.name} ainda te deve {fmt(c.current_balance)}
            <small>Lembrete da cobrança que você enviou</small>
          </div>
          <button type="button" className="am-btn p" onClick={() => onChargeAgain(c)}>
            Cobrar de novo
          </button>
          <button type="button" className="am-btn" onClick={() => onDismissCharge(c.id)}>
            Dispensar
          </button>
        </div>
      ))}
      {confirmations.map((s) => {
        const iPaid = s.payer_id !== s.created_by_id;
        const who = s.created_by_id === s.payer_id ? s.payer : s.receiver;
        return (
          <div className="am-pr" key={s.id}>
            <span className="am-pr-i">
              <IconUser />
            </span>
            <div className="tx">
              {who?.name} diz que {iPaid ? 'recebeu de você' : 'te pagou'} {fmt(s.amount)}
              <small>Confirme para o saldo mudar{s.method ? ` · ${s.method}` : ''}</small>
            </div>
            <button type="button" className="am-btn p" onClick={() => onConfirmSettlement(s.id)}>
              Confirmar
            </button>
            <button type="button" className="am-btn" onClick={() => onContestSettlement(s.id)}>
              Não foi isso
            </button>
          </div>
        );
      })}
      {children}
      {empty && <div className="empty-card"><EmptyState icon={IconCheck} title="Nada esperando por você" /></div>}
    </ModalBase>
  );
}
