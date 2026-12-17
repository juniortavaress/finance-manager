// Modal para adicionar um amigo: buscar usuário, criar contato e gerenciar convites.
// Usado por: pages/friends/overview/FriendsOverview.jsx

import { useEffect, useState } from 'react';
import { friendsApi } from '../../../../../api/resources';
import { useToast } from '../../../toast/ToastContext';
import EmptyState from '../../../../components/feedback/EmptyState';
import { IconCopy, IconSend, IconUsers } from '../../../../components/icons/index';
import InfoTooltip from '../../../tooltip/InfoTooltip';
import RowMenu from '../../../../components/lists/RowMenu';
import { avatarColors, initials } from '../../../../utils/friends/friendsUi';
import ModalBase from '../../ModalBase';

const TABS = [
  ['buscar', 'Buscar'],
  ['link', 'Por link'],
  ['contato', 'Sem conta'],
  ['pendentes', 'Pendentes'],
];

function Person({ person, children, sub }) {
  const [bg, fg] = avatarColors(person.id);
  return (
    <div className="am-prow" style={{ cursor: 'default' }}>
      <span className="am-av m" style={{ background: bg, color: fg }}>
        {initials(person.name)}
      </span>
      <div className="nm">
        {person.name}
        <small>{sub}</small>
      </div>
      {children}
    </div>
  );
}

/**
 * Adicionar amigo: buscar quem ja tem conta, convidar por link (WhatsApp ou
 * copiando) ou cadastrar alguem sem conta. Embaixo, os pedidos pendentes.
 */
export default function AddFriendModal({ open, onClose, onSent, requests, onAccept, onReject, onCancel }) {
  const { showError, showSuccess } = useToast();
  const [tab, setTab] = useState('buscar');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [sentIds, setSentIds] = useState(new Set());
  const [link, setLink] = useState(null);
  const [form, setForm] = useState({ name: '', email: '', phone: '' });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) {
      setTab('buscar');
      setQuery('');
      setResults([]);
      setSentIds(new Set());
      setForm({ name: '', email: '', phone: '' });
    }
  }, [open]);

  useEffect(() => {
    if (!open || tab !== 'buscar' || query.trim().length < 2) {
      setResults([]);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(() => {
      friendsApi
        .search(query.trim())
        .then((data) => {
          if (!cancelled) setResults(data.users);
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, open, tab]);

  useEffect(() => {
    if (!open || tab !== 'link') return;
    friendsApi
      .link()
      .then(setLink)
      .catch((err) => showError(err.message || 'Não foi possível gerar o link.'));
  }, [open, tab, showError]);

  if (!open) return null;

  const url = link ? `${window.location.origin}/convite/amigo/${link.token}` : '';
  const received = requests?.received || [];
  const sent = requests?.sent || [];
  const pendingCount = received.length + sent.length;

  async function handleSend(userId) {
    try {
      await friendsApi.sendRequest(userId);
      setSentIds((prev) => new Set(prev).add(userId));
      onSent?.();
    } catch (err) {
      showError(err.message || 'Não foi possível enviar a solicitação.');
    }
  }

  async function regenerate() {
    try {
      setLink(await friendsApi.regenerateLink());
      showSuccess('Novo link gerado. O anterior deixou de valer.');
    } catch (err) {
      showError(err.message || 'Não foi possível gerar um novo link.');
    }
  }

  function copy() {
    navigator.clipboard.writeText(url).then(() => showSuccess('Link copiado.'));
  }

  function whatsapp() {
    const text = `Me adiciona no Atmos pra gente dividir as contas: ${url}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  }

  async function addWithoutAccount(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await friendsApi.createPlaceholder({ name: form.name, email: form.email, phone: form.phone });
      showSuccess(`${form.name.trim()} foi adicionado(a).`);
      setForm({ name: '', email: '', phone: '' });
      onSent?.();
    } catch (err) {
      showError(err.message || 'Não foi possível adicionar a pessoa.');
    } finally {
      setSaving(false);
    }
  }

  const setField = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <ModalBase
      open={open}
      onClose={onClose}
      title="Adicionar amigo"
      scroll
      onSubmit={tab === 'contato' ? addWithoutAccount : undefined}
      footer={
        tab === 'contato' ? (
          <>
            <div className="btn btn-ghost" onClick={onClose}>
              Cancelar
            </div>
            <button type="submit" className="btn btn-primary" disabled={saving || !form.name.trim()}>
              {saving ? 'Adicionando...' : 'Adicionar sem conta'}
            </button>
          </>
        ) : undefined
      }
    >
      <div className="am-seg2">
        {TABS.map(([k, label]) => (
          <button type="button" key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            {label}
            {k === 'pendentes' && pendingCount > 0 && <span className="am-cnt"> {pendingCount}</span>}
          </button>
        ))}
      </div>

      {tab === 'buscar' && (
        <>
          <div className="field">
            <label>
              Nome ou e-mail <InfoTooltip text="Pelo e-mail completo, ou pelo nome de quem tem amigos ou grupos em comum com você." />
            </label>
            <input type="text" placeholder="Nome ou e-mail completo" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
          </div>
          {searching && <div className="am-hint">Buscando...</div>}
          {!searching && query.trim().length >= 2 && results.length === 0 && <div className="am-hint">Nenhum usuário encontrado.</div>}
          {results.length > 0 && (
            <div className="am-plist">
              {results.map((u) => (
                <Person
                  key={u.id}
                  person={u}
                  sub={[u.email, u.mutual_friends ? `${u.mutual_friends} ${u.mutual_friends === 1 ? 'amigo' : 'amigos'} em comum` : null].filter(Boolean).join(' · ')}
                >
                  <button type="button" className={sentIds.has(u.id) ? 'am-btn' : 'am-btn p'} disabled={sentIds.has(u.id)} onClick={() => handleSend(u.id)}>
                    {sentIds.has(u.id) ? 'Pedido enviado' : 'Adicionar'}
                  </button>
                </Person>
              ))}
            </div>
          )}
        </>
      )}

      {tab === 'link' && (
        <div className="field">
          <label>Link de convite</label>
          <div className="am-link">
            <span>{url || 'Gerando link...'}</span>
            <button type="button" className="row-menu-btn" title="Copiar link" aria-label="Copiar link" onClick={copy} disabled={!url}>
              <IconCopy />
            </button>
            <button type="button" className="row-menu-btn" title="Enviar no WhatsApp" aria-label="Enviar no WhatsApp" onClick={whatsapp} disabled={!url}>
              <IconSend />
            </button>
            <RowMenu label="Opções do link" items={[{ key: 'new', label: 'Gerar novo link', onSelect: regenerate }]} />
          </div>
        </div>
      )}

      {tab === 'contato' && (
        <>
          <div className="field">
            <label>Nome</label>
            <input type="text" value={form.name} maxLength={120} onChange={setField('name')} autoFocus />
          </div>
          <div className="am-grid2 even">
            <div className="field">
              <label>E-mail (opcional)</label>
              <input type="email" value={form.email} placeholder="para vincular depois" onChange={setField('email')} />
            </div>
            <div className="field">
              <label>Telefone (opcional)</label>
              <input type="tel" value={form.phone} placeholder="(11) 9…" onChange={setField('phone')} />
            </div>
          </div>
        </>
      )}

      {tab === 'pendentes' &&
        (pendingCount === 0 ? (
          <div className="empty-card">
            <EmptyState icon={IconUsers} title="Nenhum pedido pendente" subtitle="Pedidos enviados e recebidos aparecem aqui." />
          </div>
        ) : (
          <div className="am-plist">
            {received.map((r) => (
              <Person key={r.id} person={r.requester} sub="te enviou um pedido">
                <button type="button" className="am-btn p" onClick={() => onAccept(r.id)}>Aceitar</button>
                <button type="button" className="am-btn" onClick={() => onReject(r.id)}>Recusar</button>
              </Person>
            ))}
            {sent.map((r) => (
              <Person key={r.id} person={r.addressee} sub="enviado por você · aguardando">
                <button type="button" className="am-btn" onClick={() => onCancel(r.id)}>Cancelar</button>
              </Person>
            ))}
          </div>
        ))}
    </ModalBase>
  );
}
