// Modal para cobrar um amigo: canal de envio, mensagem e chave Pix opcional.
// Usado por:
//   - pages/friends/friend-detail/FriendDetail.jsx
//   - pages/friends/group-detail/GroupDetail.jsx
//   - pages/friends/overview/FriendsOverview.jsx

import { useEffect, useMemo, useState } from 'react';
import { friendsApi } from '../../../../../api/resources';
import { useAuth } from '../../../../auth/AuthContext';
import { useToast } from '../../../toast/ToastContext';
import { fmt } from '../../../../utils/format';
import { avatarColors, initials } from '../../../../utils/friends/friendsUi';
import ModalBase from '../../ModalBase';

const CHANNELS = [
  { key: 'whatsapp', label: 'WhatsApp', button: 'Abrir no WhatsApp' },
  { key: 'email', label: 'E-mail', button: 'Enviar e-mail' },
  { key: 'notification', label: 'Notificação', button: 'Enviar notificação' },
  { key: 'copy', label: 'Copiar', button: 'Copiar texto' },
];

const PIX_TYPES = { cpf: 'CPF', phone: 'telefone', email: 'e-mail', random: 'chave aleatória' };

function firstName(name) {
  return (name || '').trim().split(/\s+/)[0] || '';
}

/**
 * "Cobrar": monta a mensagem de cobranca para quem me deve e envia pelo canal
 * escolhido. O registro vai ao servidor (para o lembrete em 7 dias e, na
 * notificacao, para o amigo ver nas pendencias dele).
 */
export default function ChargeModal({ open, onClose, friend, onDone, currency = 'BRL' }) {
  const { user } = useAuth();
  const { showSuccess, showError } = useToast();
  const [channel, setChannel] = useState('whatsapp');
  const [withPix, setWithPix] = useState(true);
  const [detailed, setDetailed] = useState(false);
  const [remind, setRemind] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setChannel('whatsapp');
    setWithPix(true);
    setDetailed(false);
    setRemind(true);
  }, [open]);

  const amount = Math.max(friend?.balance || 0, 0);
  const hasPix = !!user?.pix_key;
  const breakdown = useMemo(
    () => (friend?.balance_breakdown || []).filter((b) => b.amount > 0 && (b.currency || 'BRL') === currency),
    [friend, currency]
  );

  const message = useMemo(() => {
    if (!friend) return '';
    let msg = `Oi, ${firstName(friend.name)}! Passando pra acertar nossas contas: ficou ${fmt(amount, currency)} pra você.`;
    if (detailed && breakdown.length) {
      msg += '\n\n' + breakdown.map((b) => `- ${b.group_name || 'Avulsas'}: ${fmt(b.amount, currency)}`).join('\n');
      msg += '\n(já descontado o que você pagou)';
    }
    if (withPix && hasPix) {
      msg += `\n\nPix (${PIX_TYPES[user.pix_key_type] || 'chave'}): ${user.pix_key} (${firstName(user.name)})`;
    }
    return msg + '\n\nEnviado pelo Atmos';
  }, [friend, amount, currency, detailed, breakdown, withPix, hasPix, user]);

  if (!open || !friend) return null;
  const [bg, fg] = avatarColors(friend.id);
  const current = CHANNELS.find((c) => c.key === channel);

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await friendsApi.createCharge(friend.id, {
        amount,
        message,
        channel,
        remind_in_days: remind ? 7 : null,
      });
      if (channel === 'whatsapp') {
        window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank', 'noopener');
      } else if (channel === 'email') {
        window.location.href = `mailto:${friend.email}?subject=${encodeURIComponent('Acerto de contas')}&body=${encodeURIComponent(message)}`;
      } else if (channel === 'copy') {
        await navigator.clipboard.writeText(message);
      }
      showSuccess(channel === 'notification' ? 'Cobrança enviada.' : channel === 'copy' ? 'Texto copiado.' : 'Cobrança registrada.');
      onDone?.();
    } catch (err) {
      showError(err.message || 'Não foi possível cobrar.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalBase
      open={open}
      onClose={onClose}
      title="Cobrar"
      onSubmit={handleSubmit}
      footer={
        <>
          <div className="btn btn-ghost" onClick={onClose}>
            Cancelar
          </div>
          <button className="btn btn-primary" type="submit" disabled={submitting || amount <= 0}>
            {submitting ? 'Enviando...' : current.button}
          </button>
        </>
      }
    >
      <div className="am-whois">
        <span className="am-av l" style={{ background: bg, color: fg }}>
          {initials(friend.name)}
        </span>
        <div style={{ flex: 1 }}>
          <div className="nm">{friend.name}</div>
          <div className="mut">te deve {fmt(amount, currency)}</div>
        </div>
      </div>

      <div className="field">
        <label>Enviar por</label>
        <div className="am-chips">
          {CHANNELS.map((c) => (
            <button type="button" key={c.key} className={`am-chip${channel === c.key ? ' on' : ''}`} onClick={() => setChannel(c.key)}>
              {c.label}
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <label>Mensagem</label>
        <div className="am-msg">{message}</div>
      </div>

      <Toggle
        title="Incluir minha chave Pix"
        sub={hasPix ? `Chave cadastrada: ${PIX_TYPES[user.pix_key_type] || 'chave'} ${user.pix_key}` : 'Cadastre sua chave em Configurações → Preferências'}
        on={withPix && hasPix}
        disabled={!hasPix}
        onChange={setWithPix}
      />
      <Toggle title="Detalhar as despesas" sub="lista cada origem do saldo no corpo da mensagem" on={detailed} onChange={setDetailed} />
      <Toggle title="Lembrar de novo em 7 dias" sub="se o saldo continuar em aberto" on={remind} onChange={setRemind} />
    </ModalBase>
  );
}

function Toggle({ title, sub, on, onChange, disabled }) {
  return (
    <div className="am-tgl">
      <div className="t">
        {title}
        <small>{sub}</small>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={title}
        disabled={disabled}
        className={`set-switch${on ? ' on' : ''}`}
        onClick={() => onChange(!on)}
      >
        <span />
      </button>
    </div>
  );
}
