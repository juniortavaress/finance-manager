// Página Usuários do admin (/admin/usuarios): lista com busca, situação, último acesso e o modal de cada um.
// Usado por: app/App.jsx

import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { adminApi } from '../../../api/resources';
import { useFetch } from '../../../shared/hooks/useFetch';
import Dropdown from '../../../shared/ui/dropdown/Dropdown';
import EmptyState from '../../../shared/components/feedback/EmptyState';
import Skeleton from '../../../shared/components/feedback/Skeleton';
import LoadMoreButton from '../../../shared/components/lists/LoadMoreButton';
import UserAvatar from '../../../shared/components/layout/UserAvatar';
import { IconSearch, IconUsers } from '../../../shared/components/icons/index';
import AdminUserModal from '../../../shared/ui/modals/admin/AdminUserModal';
import { ROLE_LABELS, STATUS_LABELS, dateTime, timeAgo } from '../../../shared/utils/admin';

const PAGE_SIZE = 50;

const TABS = [
  ['all', 'Todos'],
  ['active', 'Ativos'],
  ['inactive', 'Inativos'],
  ['blocked', 'Bloqueados'],
  ['admin', 'Admins'],
];

const SORTS = [
  ['last_seen', 'Último acesso'],
  ['name', 'Nome'],
  ['created', 'Cadastro mais recente'],
];

function useDebounced(value, delay = 250) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

function UserRow({ user, onOpen }) {
  return (
    <button type="button" className={`adm-row${user.status === 'blocked' ? ' blocked' : ''}`} onClick={() => onOpen(user.id)}>
      <UserAvatar className="adm-avatar" name={user.name} url={user.avatar_url} />
      <span className="adm-row-main">
        <span className="t1">
          {user.name}
          {user.is_me && <span className="adm-tag">você</span>}
          {user.role === 'admin' && <span className="adm-tag role-admin">{ROLE_LABELS.admin}</span>}
          {user.status !== 'active' && <span className={`adm-tag status-${user.status}`}>{STATUS_LABELS[user.status]}</span>}
        </span>
        <span className="t2">{user.email}</span>
      </span>
      <span className="adm-col adm-col-keep" title={dateTime(user.last_seen_at)}>
        <small>Último acesso</small>
        {timeAgo(user.last_seen_at)}
      </span>
      <span className="adm-col adm-col-num" title="Dias com acesso nos últimos 30 dias">
        <small>Dias ativos</small>
        <span className="num">{user.access_days_30}</span>
      </span>
      <span className="adm-col adm-col-num" title="Aparelhos conectados agora">
        <small>Aparelhos</small>
        <span className="num">{user.active_sessions}</span>
      </span>
      <span className="adm-col adm-col-date adm-col-created">
        <small>Cadastro</small>
        {new Date(user.created_at).toLocaleDateString('pt-BR')}
      </span>
    </button>
  );
}

export default function AdminUsers() {
  const [searchParams, setSearchParams] = useSearchParams();
  const requested = searchParams.get('status');
  const status = TABS.some(([key]) => key === requested) ? requested : 'all';
  const [sort, setSort] = useState('last_seen');
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim());
  const [pages, setPages] = useState(1);
  const [openUserId, setOpenUserId] = useState(null);

  // Trocar filtro, busca ou ordem volta para a primeira página.
  useEffect(() => setPages(1), [status, sort, q]);

  const { data, loading, reload } = useFetch(
    (signal) => adminApi.users({ status, sort, q, page: 1, page_size: PAGE_SIZE * pages }, signal),
    [status, sort, q, pages],
    { cacheKey: 'admin.users' }
  );
  const users = data?.users || [];
  const counts = data?.counts;
  const firstLoad = loading && !data;

  function setStatus(key) {
    setSearchParams(key === 'all' ? {} : { status: key }, { replace: true });
  }

  return (
    <div className="screen active">
      <div className="acct-topbar">
        <div className="bank-title">
          <div className="bank-logo acct-all-logo" style={{ width: 56, height: 56 }}>
            <IconUsers />
          </div>
          <div>
            <h1>Usuários</h1>
            <p className="page-sub">Quem usa o Atmos, quando acessou e o que pode fazer.</p>
          </div>
        </div>
      </div>

      <div className="bank-tabs adm-tabs">
        <div className="adm-tab-list">
          {TABS.map(([key, label]) => (
            <button type="button" key={key} className={`bank-tab${status === key ? ' active' : ''}`} onClick={() => setStatus(key)}>
              {label}
              {counts && <span className="bank-tab-count num">{counts[key]}</span>}
            </button>
          ))}
        </div>
        <div className="bank-tools">
          <div className="adm-sort">
            <Dropdown value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Ordenar por">
              {SORTS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Dropdown>
          </div>
          <div className="bank-search">
            <label>
              <IconSearch aria-hidden="true" />
              <input
                type="text"
                placeholder="Nome ou e-mail"
                aria-label="Buscar nome ou e-mail"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
          </div>
        </div>
      </div>

      <div className="card adm-list">
        {firstLoad ? (
          [0, 1, 2, 3].map((i) => (
            <div className="adm-row static" key={i}>
              <Skeleton width={36} height={36} radius={18} />
              <span className="adm-row-main">
                <Skeleton width={160} height={14} />
              </span>
            </div>
          ))
        ) : users.length === 0 ? (
          <EmptyState
            icon={IconUsers}
            title="Nenhum usuário encontrado"
            subtitle={q ? 'Tente outro nome ou e-mail.' : 'Troque a aba para ver outros usuários.'}
          />
        ) : (
          users.map((u) => <UserRow key={u.id} user={u} onOpen={setOpenUserId} />)
        )}
        <LoadMoreButton shown={users.length} total={data?.total} loading={loading} onClick={() => setPages((p) => p + 1)} />
      </div>

      <AdminUserModal userId={openUserId} onClose={() => setOpenUserId(null)} onChanged={reload} />
    </div>
  );
}
