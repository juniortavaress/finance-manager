// Página Registro de ações do admin (/admin/registro): quem bloqueou, excluiu, mudou papéis ou eventos, e quando.
// Usado por: app/App.jsx

import { useState } from 'react';
import { adminApi } from '../../../api/resources';
import { useFetch } from '../../../shared/hooks/useFetch';
import EmptyState from '../../../shared/components/feedback/EmptyState';
import Skeleton from '../../../shared/components/feedback/Skeleton';
import LoadMoreButton from '../../../shared/components/lists/LoadMoreButton';
import UserAvatar from '../../../shared/components/layout/UserAvatar';
import { IconLog } from '../../../shared/components/icons/index';
import AdminUserModal from '../../../shared/ui/modals/admin/AdminUserModal';
import { ACTION_FILTERS, dateTime, describeAction } from '../../../shared/utils/admin';

const PAGE_SIZE = 50;

function dayTitle(iso) {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return 'Hoje';
  if (date.toDateString() === yesterday.toDateString()) return 'Ontem';
  return date.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
}

function groupByDay(entries) {
  const groups = [];
  entries.forEach((e) => {
    const key = new Date(e.created_at).toDateString();
    const last = groups[groups.length - 1];
    if (last?.key === key) last.items.push(e);
    else groups.push({ key, title: dayTitle(e.created_at), items: [e] });
  });
  return groups;
}

export default function AuditLog() {
  const [action, setAction] = useState('');
  const [pages, setPages] = useState(1);
  const [openUserId, setOpenUserId] = useState(null);
  const { data, loading } = useFetch(
    (signal) => adminApi.auditLog({ action, page: 1, page_size: PAGE_SIZE * pages }, signal),
    [action, pages],
    { cacheKey: 'admin.audit' }
  );
  const entries = data?.entries || [];

  return (
    <div className="screen active">
      <div className="acct-topbar">
        <div className="bank-title">
          <div className="bank-logo acct-all-logo" style={{ width: 56, height: 56 }}>
            <IconLog />
          </div>
          <div>
            <h1>Registro de ações</h1>
            <p className="page-sub">Tudo o que os admins fizeram, do mais recente ao mais antigo.</p>
          </div>
        </div>
      </div>

      <div className="bank-tabs adm-tabs">
        <div className="adm-tab-list">
          {ACTION_FILTERS.map((f) => (
            <button
              type="button"
              key={f.value || 'all'}
              className={`bank-tab${action === f.value ? ' active' : ''}`}
              onClick={() => {
                setAction(f.value);
                setPages(1);
              }}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="card adm-list">
        {loading && !data ? (
          [0, 1, 2].map((i) => (
            <div className="adm-row static" key={i}>
              <Skeleton width={36} height={36} radius={18} />
              <span className="adm-row-main">
                <Skeleton width={260} height={14} />
              </span>
            </div>
          ))
        ) : entries.length === 0 ? (
          <EmptyState icon={IconLog} title="Nenhuma ação registrada" subtitle={action ? 'Troque o filtro para ver outras ações.' : 'Bloqueios, exclusões e mudanças de papel aparecem aqui.'} />
        ) : (
          groupByDay(entries).map((g) => (
            <div key={g.key}>
              <div className="adm-day">{g.title}</div>
              {g.items.map((e) => {
                const canOpen = e.target && e.action !== 'user.delete';
                return (
                  <div
                    key={e.id}
                    className={`adm-row${canOpen ? '' : ' static'}`}
                    role={canOpen ? 'button' : undefined}
                    tabIndex={canOpen ? 0 : undefined}
                    onClick={canOpen ? () => setOpenUserId(e.target.id) : undefined}
                    onKeyDown={canOpen ? (ev) => ev.key === 'Enter' && setOpenUserId(e.target.id) : undefined}
                  >
                    <UserAvatar className="adm-avatar" name={e.actor?.name} url={e.actor?.avatar_url} />
                    <span className="adm-row-main">
                      <span className="t1 wrap">
                        <b>{e.actor?.name}</b> {describeAction(e)}
                      </span>
                    </span>
                    <time className="adm-when" title={dateTime(e.created_at)}>
                      {new Date(e.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                    </time>
                  </div>
                );
              })}
            </div>
          ))
        )}
        <LoadMoreButton shown={entries.length} total={data?.total} loading={loading} onClick={() => setPages((p) => p + 1)} />
      </div>

      <AdminUserModal userId={openUserId} onClose={() => setOpenUserId(null)} />
    </div>
  );
}
