// Modal para criar um grupo de despesas.
// Usado por:
//   - pages/friends/group-detail/GroupDetail.jsx
//   - pages/friends/overview/FriendsOverview.jsx

import { useEffect, useMemo, useState } from 'react';
import { friendsApi, groupsApi } from '../../../../../api/resources';
import { useAuth } from '../../../../auth/AuthContext';
import { useToast } from '../../../toast/ToastContext';
import { avatarColors, initials } from '../../../../utils/friends/friendsUi';
import ModalBase from '../../ModalBase';
import Dropdown from '../../../dropdown/Dropdown';

const KINDS = [
  ['viagem', 'Viagem', '✈️'],
  ['casa', 'Casa', '🏠'],
  ['casal', 'Casal', '❤️'],
  ['evento', 'Evento', '🎉'],
  ['outro', 'Outro', '👥'],
];
const COLORS = ['#0f5c5c', '#a6432c', '#c0912f', '#820ad1', '#3d7a8c', '#1c2b29'];
const CURRENCIES = [
  ['BRL', 'BRL · Real'],
  ['USD', 'USD · Dólar'],
  ['EUR', 'EUR · Euro'],
  ['GBP', 'GBP · Libra'],
  ['ARS', 'ARS · Peso argentino'],
  ['CLP', 'CLP · Peso chileno'],
  ['UYU', 'UYU · Peso uruguaio'],
  ['PYG', 'PYG · Guarani'],
  ['CAD', 'CAD · Dólar canadense'],
  ['AUD', 'AUD · Dólar australiano'],
  ['JPY', 'JPY · Iene'],
  ['CHF', 'CHF · Franco suíço'],
];

const Check = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

/**
 * Cria ou edita um grupo. Criar: nome, moeda, tipo, cor, periodo, quem participa
 * (amigos e pessoas sem conta), simplificar dividas e entrada por link.
 * Editar (`group`): o mesmo formulario sem a escolha de participantes (membros
 * ficam na aba Configuracoes do grupo).
 */
export default function NewGroupModal({ open, onClose, onSaved, group, friends = [], onFriendsChange }) {
  const isEditing = !!group;
  const { user } = useAuth();
  const { showSuccess, showError } = useToast();
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState('BRL');
  const [kind, setKind] = useState('viagem');
  const [color, setColor] = useState(COLORS[0]);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [selected, setSelected] = useState([]);
  const [simplify, setSimplify] = useState(true);
  const [link, setLink] = useState(false);
  const [extra, setExtra] = useState([]);
  const [newName, setNewName] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    setNewName('');
    setExtra([]);
    if (group) {
      setName(group.name);
      setCurrency(group.currency || 'BRL');
      setKind(group.kind || 'outro');
      setColor(group.color_hex || COLORS[0]);
      setStart(group.period_start || '');
      setEnd(group.period_end || '');
      setSimplify(!!group.simplify_debts);
      setLink(!!group.invite_enabled);
    } else {
      setName('');
      setCurrency('BRL');
      setKind('viagem');
      setColor(COLORS[0]);
      setStart('');
      setEnd('');
      setSelected([]);
      setSimplify(true);
      setLink(false);
    }
  }, [open, group]);

  const people = useMemo(() => [...friends, ...extra.filter((x) => !friends.some((f) => f.id === x.id))], [friends, extra]);
  const count = selected.length + 1;
  const icon = KINDS.find(([k]) => k === kind)?.[2] || '👥';

  function toggle(id) {
    setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  }

  async function addWithoutAccount() {
    const person = newName.trim();
    if (!person) return;
    try {
      const res = await friendsApi.createPlaceholder({ name: person });
      setExtra((cur) => [...cur, res.user]);
      setSelected((cur) => [...cur, res.user.id]);
      setNewName('');
      onFriendsChange?.();
    } catch (err) {
      showError(err.message || 'Não foi possível adicionar a pessoa.');
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!name.trim()) return setError('Informe o nome do grupo.');
    const body = {
      name: name.trim(),
      currency,
      kind,
      color_hex: color,
      icon,
      period_start: start || null,
      period_end: end || null,
      simplify_debts: simplify,
    };
    setSubmitting(true);
    try {
      if (isEditing) {
        await groupsApi.update(group.id, { ...body, invite_enabled: link });
        showSuccess('Grupo atualizado com sucesso.');
      } else {
        await groupsApi.create({ ...body, member_ids: selected, invite_enabled: link });
        showSuccess('Grupo criado com sucesso.');
      }
      onSaved?.();
    } catch (err) {
      const message = err.message || 'Não foi possível salvar o grupo.';
      setError(message);
      showError(message);
    } finally {
      setSubmitting(false);
    }
  }

  const me = { id: user?.id, name: 'Você' };
  const [meBg, meFg] = avatarColors(me.id);

  return (
    <ModalBase
      open={open}
      onClose={onClose}
      title={isEditing ? 'Editar grupo' : 'Novo grupo'}
      scroll
      onSubmit={handleSubmit}
      footer={
        <>
          <div className="btn btn-ghost" onClick={onClose}>
            Cancelar
          </div>
          <button className="btn btn-primary" type="submit" disabled={submitting}>
            {submitting ? 'Salvando...' : isEditing ? 'Salvar' : `Criar grupo (${count} ${count === 1 ? 'pessoa' : 'pessoas'})`}
          </button>
        </>
      }
    >
      <div className="am-grid2">
        <div className="field">
          <label>Nome do grupo</label>
          <input type="text" value={name} maxLength={80} placeholder="Ex.: Réveillon na serra" onChange={(e) => setName(e.target.value)} autoFocus />
        </div>
        <div className="field">
          <label>Moeda</label>
          <Dropdown value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {CURRENCIES.map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </Dropdown>
        </div>
      </div>

      <div className="field">
        <label>Tipo</label>
        <div className="am-chips">
          {KINDS.map(([k, label]) => (
            <button type="button" key={k} className={`am-chip${kind === k ? ' on' : ''}`} onClick={() => setKind(k)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="am-grid2 even">
        <div className="field">
          <label>Cor</label>
          <div className="am-swatches">
            {COLORS.map((c) => (
              <i key={c} className={color === c ? 'on' : ''} style={{ background: c }} onClick={() => setColor(c)} />
            ))}
          </div>
        </div>
        <div className="field">
          <label>Período (opcional)</label>
          <div style={{ display: 'flex', gap: 6 }}>
            <input type="date" value={start} onChange={(e) => setStart(e.target.value)} aria-label="Início do período" />
            <input type="date" value={end} min={start || undefined} onChange={(e) => setEnd(e.target.value)} aria-label="Fim do período" />
          </div>
        </div>
      </div>

      {!isEditing && (
        <>
          <div className="am-sec">Quem participa</div>
          <div className="am-plist">
            <div className="am-prow" style={{ cursor: 'default' }}>
              <span className="am-ck on"><Check /></span>
              <span className="am-av m" style={{ background: meBg, color: meFg }}>{initials(user?.name)}</span>
              <div className="nm">Você <span className="am-tag v">admin</span></div>
            </div>
            {people.map((p) => {
              const [bg, fg] = avatarColors(p.id);
              const on = selected.includes(p.id);
              return (
                <div className="am-prow" key={p.id} onClick={() => toggle(p.id)}>
                  <span className={`am-ck${on ? ' on' : ''}`}>{on && <Check />}</span>
                  <span className="am-av m" style={{ background: bg, color: fg }}>{initials(p.name)}</span>
                  <div className="nm">
                    {p.name} {p.is_placeholder && <span className="am-tag o">sem conta</span>}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="am-inline-add">
            <input
              type="text"
              value={newName}
              maxLength={120}
              placeholder="Adicionar alguém sem conta (nome)"
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addWithoutAccount();
                }
              }}
            />
            <button type="button" className="am-btn" onClick={addWithoutAccount} disabled={!newName.trim()}>
              Adicionar
            </button>
          </div>
        </>
      )}

      <Toggle title="Simplificar dívidas" sub="reduz o número de transferências para zerar o grupo" on={simplify} onChange={setSimplify} />
      <Toggle title="Permitir entrada por link" sub="quem tiver o link entra sem precisar de convite" on={link} onChange={setLink} />
      <div className="am-note" style={{ marginTop: 6 }}>
        {simplify
          ? 'Com a simplificação, o app recalcula quem paga a quem de forma otimizada. O saldo de cada pessoa continua exatamente o mesmo.'
          : 'Sem simplificação, cada pessoa só deve a quem realmente pagou por ela, o que costuma ser mais fácil de entender.'}
      </div>
      {error && <p style={{ marginTop: 12, fontSize: 12.5, color: 'var(--brick)' }}>{error}</p>}
    </ModalBase>
  );
}

function Toggle({ title, sub, on, onChange }) {
  return (
    <div className="am-tgl">
      <div className="t">
        {title}
        <small>{sub}</small>
      </div>
      <button type="button" role="switch" aria-checked={on} aria-label={title} className={`set-switch${on ? ' on' : ''}`} onClick={() => onChange(!on)}>
        <span />
      </button>
    </div>
  );
}
