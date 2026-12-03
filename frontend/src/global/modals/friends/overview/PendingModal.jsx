import ModalBase from '../../base/ModalBase';
import { IconUser } from '../../../../components/icons';

/**
 * Tudo o que espera uma resposta sua em Amigos: pedidos de amizade e
 * pagamentos para vincular a uma conta. Os cards de pagamento chegam por
 * `children`, ja montados pela pagina.
 */
export default function PendingModal({ open, onClose, requests, onAccept, onReject, children, empty }) {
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
      {children}
      {empty && <div className="am-empty">Nada esperando por você.</div>}
    </ModalBase>
  );
}
