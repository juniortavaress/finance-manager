// Modal para adicionar um amigo: buscar usuário, criar contato e gerenciar convites.
// Usado por: pages/friends/overview/FriendsOverview.jsx

import { useEffect, useState } from 'react';
import { friendsApi } from '../../../../../api/resources';
import { useToast } from '../../../toast/ToastContext';
import { IconSearch } from '../../../../components/icons/index';
import { avatarColors, initials } from '../../../../utils/friends/friendsUi';
import ModalBase from '../../ModalBase';

const TABS = [
  ['buscar', 'Buscar'],
  ['link', 'Por link'],
  ['contato', 'Sem conta'],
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
    <ModalBase open={open} onClose={onClose} title="Adicionar amigo" scroll>
      <div className="am-seg2">
        {TABS.map(([k, label]) => (
          <button type="button" key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'buscar' && (
        <>
          <div className="field">
            <label>Nome ou e-mail</label>
            <div className="filter-search">
              <IconSearch />
              <input type="text" placeholder="Digite ao menos 2 letras..." value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
            </div>
          </div>
          {searching && <div className="am-hint">Buscando...</div>}
          {!searching && query.trim().length >= 2 && results.length === 0 && <div className="am-hint">Nenhum usuário encontrado.</div>}
          {results.length > 0 && (
            <div className="am-plist">
              {results.map((u) => (
                <Person
                  key={u.id}
                  person={u}
                  sub={`${u.email}${u.mutual_friends ? ` · ${u.mutual_friends} ${u.mutual_friends === 1 ? 'amigo' : 'amigos'} em comum` : ''}`}
                >
                  <button type="button" className={sentIds.has(u.id) ? 'am-btn' : 'am-btn p'} disabled={sentIds.has(u.id)} onClick={() => handleSend(u.id)}>
                    {sentIds.has(u.id) ? 'Pedido enviado' : 'Adicionar'}
                  </button>
                </Person>
              ))}
            </div>
          )}
          <div className="am-hint">Só aparece quem já tem conta no Atmos.</div>
        </>
      )}

      {tab === 'link' && (
        <>
          <p className="am-ptext">Qualquer pessoa com o link pode se tornar sua amiga, mesmo sem conta ainda.</p>
          <div className="am-link">
            <span>{url || 'Gerando link...'}</span>
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <button type="button" className="am-btn g" style={{ flex: 1, padding: '10px 14px', fontSize: 13 }} onClick={whatsapp} disabled={!url}>
              Enviar no WhatsApp
            </button>
            <button type="button" className="am-btn p" style={{ flex: 1, padding: '10px 14px', fontSize: 13 }} onClick={copy} disabled={!url}>
              Copiar link
            </button>
          </div>
          <div style={{ display: 'flex', marginTop: 8 }}>
            <button type="button" className="am-btn" style={{ flex: 1, padding: '10px 14px', fontSize: 13 }} onClick={regenerate}>
              Gerar novo link (revoga o atual)
            </button>
          </div>
          <div className="am-hint">O link vale por 30 dias e você pode revogá-lo quando quiser.</div>
        </>
      )}

      {tab === 'contato' && (
        <form onSubmit={addWithoutAccount}>
          <p className="am-ptext">
            Adicione alguém que ainda não usa o Atmos. Pode entrar em despesas e grupos desde já; quando criar conta com o mesmo
            e-mail, o histórico vai junto.
          </p>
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
          <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={saving || !form.name.trim()}>
            {saving ? 'Adicionando...' : 'Adicionar sem conta'}
          </button>
        </form>
      )}

      {(received.length > 0 || sent.length > 0) && (
        <>
          <div className="am-sec" style={{ marginTop: 22 }}>Pedidos pendentes</div>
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
        </>
      )}
    </ModalBase>
  );
}
