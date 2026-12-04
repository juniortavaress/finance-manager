// Modal para acertar contas com um amigo ou grupo (registrar pagamento).
// Usado por:
//   - pages/friends/friend-detail/FriendDetail.jsx
//   - pages/friends/group-detail/GroupDetail.jsx
//   - pages/friends/overview/FriendsOverview.jsx

import { useEffect, useMemo, useState } from 'react';
import { settlementsApi } from '../../../../../api/resources';
import CurrencyInput from '../../../../components/forms/CurrencyInput';
import { useAuth } from '../../../../auth/AuthContext';
import { useToast } from '../../../toast/ToastContext';
import { avatarColors, initials } from '../../../../utils/friends/friendsUi';
import { localIsoDate } from '../../../../utils/date';
import { maskToNumber } from '../../../../utils/currency';
import { fmt } from '../../../../utils/format';
import { planAllocations } from '../../../../utils/friends/settlement';
import ModalBase from '../../ModalBase';
import Dropdown from '../../../dropdown/Dropdown';

const METHODS = [
  ['pix', 'Pix'],
  ['dinheiro', 'Dinheiro'],
  ['transferencia', 'Transferência'],
  ['outro', 'Outro'],
];

const cents = (v) => Math.round((Number(v) || 0) * 100);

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
        className={`am-sw${on ? ' on' : ''}`}
        onClick={() => onChange(!on)}
      />
    </div>
  );
}

/**
 * Acertar contas (unico modal para "Eu paguei" e "Eu recebi").
 * - `friend`: a outra pessoa ({ id, name, is_placeholder }).
 * - `breakdown`: origens do saldo em BRL (avulso + grupos), positivo = ela me deve.
 *   Sem `groupId`, o usuario escolhe o que acertar; com `groupId` o acerto fica
 *   preso aquele grupo e `groupAmount` traz o saldo do par (positivo = ela me deve).
 * - `direction`: 'pago' | 'recebi' inicial (padrao: pelo sinal do saldo).
 * Por origem escolhida sai um acerto; quem foi cadastrado sem conta nao
 * confirma nada, entao o pedido de confirmacao nem aparece.
 */
export default function SettleModal({
  open,
  onClose,
  onSaved,
  friend,
  breakdown,
  groupId,
  groupAmount,
  direction: initialDirection,
  checkingAccounts = [],
  creditCardAccounts = [],
  expenseCategories = [],
  incomeCategories = [],
}) {
  const { user } = useAuth();
  const { showSuccess, showError } = useToast();
  const [direction, setDirection] = useState('pago');
  const [scope, setScope] = useState('tudo');
  const [valueMode, setValueMode] = useState('tudo');
  const [custom, setCustom] = useState('');
  const [method, setMethod] = useState('pix');
  const [date, setDate] = useState(localIsoDate());
  const [confirm, setConfirm] = useState(true);
  const [useAccount, setUseAccount] = useState(true);
  const [accountId, setAccountId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const paid = direction === 'pago';
  const sign = paid ? -1 : 1;
  const unregistered = !!friend?.is_placeholder;

  useEffect(() => {
    if (!open) return;
    const net = groupId
      ? Number(groupAmount) || 0
      : (breakdown || []).reduce((s, b) => s + b.amount, 0);
    setDirection(initialDirection || (net < 0 ? 'pago' : net > 0 ? 'recebi' : 'pago'));
    setScope('tudo');
    setValueMode('tudo');
    setCustom('');
    setMethod('pix');
    setDate(localIsoDate());
    setConfirm(!friend?.is_placeholder);
    setUseAccount(true);
    setCategoryId('');
    setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const accounts = paid ? [...checkingAccounts, ...creditCardAccounts] : checkingAccounts;
  const categories = paid ? expenseCategories : incomeCategories;

  useEffect(() => {
    setScope('tudo');
    setCategoryId('');
    setAccountId(accounts[0]?.id || '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [direction, open, checkingAccounts.length, creditCardAccounts.length]);

  const origins = useMemo(() => {
    if (groupId) {
      const value = Math.abs(Number(groupAmount) || 0);
      const matches = sign * (Number(groupAmount) || 0) > 0;
      return [{ key: 'tudo', group_id: groupId, label: 'Saldo neste grupo', sub: 'só o que está em aberto aqui', value: matches ? value : 0 }];
    }
    const list = (breakdown || []).filter((b) => sign * b.amount > 0);
    const items = list.map((b) => ({
      key: b.group_id || 'avulsa',
      group_id: b.group_id || undefined,
      label: b.group_name || 'Despesas avulsas',
      sub: b.group_id ? 'grupo' : 'só vocês dois',
      value: Math.abs(b.amount),
    }));
    const total = items.reduce((s, i) => s + cents(i.value), 0) / 100;
    return [
      {
        key: 'tudo',
        label: `Tudo com ${friend?.name?.split(' ')[0] || ''}`,
        sub: items.length ? items.map((i) => i.label).join(' + ') : 'nada em aberto nessa direção',
        value: total,
      },
      ...(items.length > 1 ? items : []),
    ];
  }, [breakdown, groupId, groupAmount, sign, friend]);

  if (!open || !friend) return null;

  const current = origins.find((o) => o.key === scope) || origins[0];
  const total = current.value;
  const amount = valueMode === 'tudo' ? total : valueMode === 'metade' ? Math.round((total * 100) / 2) / 100 : maskToNumber(custom);
  const left = Math.max(cents(total) - cents(amount), 0) / 100;

  const me = { id: user?.id, name: 'Você' };
  const from = paid ? me : friend;
  const to = paid ? friend : me;
  const avatar = (p) => {
    const [bg, fg] = avatarColors(p.id);
    return (
      <div>
        <span className="am-av l" style={{ background: bg, color: fg }}>{initials(p.id === user?.id ? user?.name : p.name)}</span>
        {p.name}
      </div>
    );
  };

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (amount <= 0) return setError('Informe um valor maior que zero.');
    if (useAccount && accounts.length > 0 && !categoryId) return setError('Escolha a categoria do lançamento na sua conta.');

    let plan;
    try {
      if (groupId) plan = [{ group_id: groupId, amount }];
      else if (current.key === 'tudo') plan = planAllocations(breakdown, sign, amount);
      else plan = [{ group_id: current.group_id, amount }];
    } catch (err) {
      return setError(err.message);
    }

    const base = {
      date,
      method,
      require_confirmation: confirm && !friend.is_placeholder,
      ...(useAccount && accounts.length > 0 ? { category_id: categoryId } : {}),
    };
    setSubmitting(true);
    let done = 0;
    try {
      // Em sequencia: cada acerto mexe no saldo da mesma conta/fatura.
      for (const part of plan) {
        const scoped = { group_id: part.group_id, friend_user_id: part.group_id ? undefined : friend.id, amount: part.amount };
        const withAccount = useAccount && accounts.length > 0;
        if (paid) {
          await settlementsApi.create({ ...base, ...scoped, receiver_id: friend.id, ...(withAccount ? { payer_account_id: accountId } : {}) });
        } else {
          await settlementsApi.receive({ ...base, ...scoped, payer_id: friend.id, ...(withAccount ? { receiver_account_id: accountId } : {}) });
        }
        done += 1;
      }
      showSuccess(base.require_confirmation ? `Acerto enviado. Falta ${friend.name.split(' ')[0]} confirmar.` : 'Acerto registrado.');
      onSaved?.();
    } catch (err) {
      const message = err.message || 'Não foi possível registrar o acerto.';
      setError(message);
      showError(done > 0 ? `${done} de ${plan.length} acertos foram registrados antes do erro: ${message}` : message);
      if (done > 0) onSaved?.();
    } finally {
      setSubmitting(false);
    }
  }

  const first = friend.name.split(' ')[0];
  const valueChips = [
    ['tudo', 'Tudo'],
    ['metade', 'Metade'],
    ['outro', 'Outro valor'],
  ];

  return (
    <ModalBase
      open={open}
      onClose={onClose}
      title="Acertar contas"
      scroll
      onSubmit={handleSubmit}
      footer={
        <>
          <div className="btn btn-ghost" onClick={onClose}>
            Cancelar
          </div>
          <button className="btn btn-primary" type="submit" disabled={submitting || amount <= 0}>
            {submitting ? 'Registrando...' : 'Registrar acerto'}
          </button>
        </>
      }
    >
      <div className="am-seg2" style={{ marginBottom: 16 }}>
        <button type="button" className={paid ? 'on' : ''} onClick={() => setDirection('pago')}>Eu paguei</button>
        <button type="button" className={!paid ? 'on' : ''} onClick={() => setDirection('recebi')}>Eu recebi</button>
      </div>

      <div className="am-flow">
        {avatar(from)}
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 12h15M14 7l5 5-5 5" />
        </svg>
        {avatar(to)}
      </div>

      {!groupId && (
        <div className="field">
          <label>O que acertar</label>
          <div className="am-opts">
            {origins.map((o) => (
              <button type="button" key={o.key} className={`am-opt${current.key === o.key ? ' on' : ''}`} onClick={() => setScope(o.key)}>
                <span className="rd" />
                <span className="tx">
                  {o.label}
                  <small>{o.sub}</small>
                </span>
                <span className="vl">{fmt(o.value)}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="field">
        <label>Quanto</label>
        <div className="am-chips">
          {valueChips.map(([k, label]) => (
            <button type="button" key={k} className={`am-chip${valueMode === k ? ' on' : ''}`} onClick={() => setValueMode(k)}>
              {label}
            </button>
          ))}
        </div>
        {valueMode === 'outro' && (
          <div style={{ marginTop: 8 }}>
            <CurrencyInput value={custom} onChange={setCustom} autoFocus />
          </div>
        )}
      </div>

      <div className="am-bigval">
        <b>{fmt(amount)}</b>
        <span>
          {total <= 0
            ? 'Nada em aberto nessa direção; o valor entra como ajuste.'
            : left <= 0
              ? `Zera o saldo com ${first}`
              : `Sobra ${fmt(left)} em aberto`}
        </span>
      </div>

      <div className="field">
        <label>Como foi pago</label>
        <div className="am-chips">
          {METHODS.map(([k, label]) => (
            <button type="button" key={k} className={`am-chip${method === k ? ' on' : ''}`} onClick={() => setMethod(k)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <label>Data</label>
        <input type="date" value={date} max={localIsoDate()} onChange={(e) => setDate(e.target.value)} />
      </div>

      {!unregistered && (
        <Toggle
          title={`Pedir confirmação a ${first}`}
          sub={`o saldo só muda depois que ${first} confirmar`}
          on={confirm}
          onChange={setConfirm}
        />
      )}
      {unregistered && (
        <div className="am-hint">{first} ainda não tem conta no Atmos, então o acerto vale na hora.</div>
      )}

      <Toggle
        title="Lançar na minha conta"
        sub={
          accounts.length === 0
            ? 'cadastre uma conta para lançar'
            : paid
              ? 'cria a saída na conta escolhida'
              : 'cria a entrada na conta escolhida'
        }
        on={useAccount && accounts.length > 0}
        disabled={accounts.length === 0}
        onChange={setUseAccount}
      />
      {useAccount && accounts.length > 0 && (
        <div className="am-grid2 even">
          <div className="field">
            <label>{paid ? 'Conta de saída' : 'Conta de entrada'}</label>
            <Dropdown value={accountId} onChange={(e) => setAccountId(e.target.value)}>
              {paid && checkingAccounts.length > 0 && (
                <optgroup label="Contas correntes">
                  {checkingAccounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                </optgroup>
              )}
              {paid && creditCardAccounts.length > 0 && (
                <optgroup label="Cartões de crédito">
                  {creditCardAccounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                </optgroup>
              )}
              {!paid && checkingAccounts.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </Dropdown>
          </div>
          <div className="field">
            <label>Categoria</label>
            <Dropdown value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">Selecione...</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.icon} {c.name}</option>
              ))}
            </Dropdown>
          </div>
        </div>
      )}

      {error && <p style={{ marginTop: 10, fontSize: 12.5, color: 'var(--brick)' }}>{error}</p>}
    </ModalBase>
  );
}
