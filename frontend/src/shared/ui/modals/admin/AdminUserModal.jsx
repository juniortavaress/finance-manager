// Modal de um usuário na área admin: acessos, uso, aparelhos, papel e as ações de bloquear, desconectar e excluir.
// Usado por:
//   - pages/admin/audit-log/AuditLog.jsx
//   - pages/admin/overview/AdminOverview.jsx
//   - pages/admin/users/AdminUsers.jsx

import { useState } from 'react';
import { adminApi } from '../../../../api/resources';
import { useFetch } from '../../../hooks/useFetch';
import { useToast } from '../../toast/ToastContext';
import ModalBase from '../ModalBase';
import ConfirmDeleteModal from '../shared/ConfirmDeleteModal';
import Dropdown from '../../dropdown/Dropdown';
import UserAvatar from '../../../components/layout/UserAvatar';
import Skeleton from '../../../components/feedback/Skeleton';
import { IconMonitor, IconPhone, IconTrash } from '../../../components/icons/index';
import { ROLE_LABELS, ROLE_OPTIONS, STATUS_LABELS, dateTime, describeAction, timeAgo } from '../../../utils/admin';

const isPhone = (device) => /iOS|Android/.test(device);

function ActivityStrip({ activity }) {
  const total = activity.filter((d) => d.active).length;
  return (
    <div className="adm-activity">
      <div className="adm-activity-grid" role="img" aria-label={`${total} dias com acesso nos últimos 90 dias`}>
        {activity.map((d) => (
          <span
            key={d.day}
            className={d.active ? 'on' : ''}
            title={`${new Date(`${d.day}T00:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })}${d.active ? ': acessou' : ''}`}
          />
        ))}
      </div>
      <div className="adm-activity-legend">
        <span>90 dias atrás</span>
        <span>hoje</span>
      </div>
    </div>
  );
}

export default function AdminUserModal({ userId, onClose, onChanged }) {
  const { showSuccess, showError } = useToast();
  const open = !!userId;
  const { data, loading, reload } = useFetch(
    (signal) => (userId ? adminApi.user(userId, signal) : Promise.resolve(null)),
    [userId]
  );
  const [confirm, setConfirm] = useState(null); // 'block' | 'logout' | 'delete'
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const detail = data && data.user?.id === userId ? data : null;
  const user = detail?.user;
  const isMe = !!user?.is_me;
  const blocked = user?.status === 'blocked';

  function changed() {
    reload();
    onChanged?.();
  }

  async function run(action, message) {
    await action();
    setConfirm(null);
    showSuccess(message);
    changed();
  }

  async function handleRole(role) {
    if (!user || role === user.role) return;
    setBusy(true);
    try {
      await adminApi.setRole(user.id, role);
      showSuccess(`${user.name} agora é ${ROLE_LABELS[role]}.`);
      changed();
    } catch (err) {
      showError(err.message || 'Não foi possível mudar o papel.');
    } finally {
      setBusy(false);
    }
  }

  async function handleUnblock() {
    setBusy(true);
    try {
      await adminApi.unblock(user.id);
      showSuccess(`${user.name} foi desbloqueado.`);
      changed();
    } catch (err) {
      showError(err.message || 'Não foi possível desbloquear.');
    } finally {
      setBusy(false);
    }
  }

  const stats = detail?.stats;

  return (
    <ModalBase
      open={open}
      onClose={onClose}
      title="Usuário"
      size="lg"
      scroll
      headActions={
        user && !isMe ? (
          <button type="button" className="modal-delete-trigger" aria-label="Excluir conta" onClick={() => setConfirm('delete')}>
            <IconTrash />
          </button>
        ) : null
      }
      footer={
        user && !isMe ? (
          <>
            <button type="button" className="btn btn-ghost" disabled={busy || user.active_sessions === 0} onClick={() => setConfirm('logout')}>
              Desconectar aparelhos
            </button>
            {blocked ? (
              <button type="button" className="btn btn-primary" disabled={busy} onClick={handleUnblock}>
                {busy ? 'Desbloqueando...' : 'Desbloquear'}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-danger"
                disabled={busy}
                onClick={() => {
                  setReason('');
                  setConfirm('block');
                }}
              >
                Bloquear
              </button>
            )}
          </>
        ) : null
      }
      outside={
        user && (
          <>
            <ConfirmDeleteModal
              open={confirm === 'block'}
              onClose={() => setConfirm(null)}
              title={`Bloquear ${user.name}`}
              message="A pessoa sai de todos os aparelhos na hora e não consegue entrar até ser desbloqueada. Os dados dela continuam guardados."
              confirmLabel="Bloquear"
              confirmingLabel="Bloqueando..."
              onConfirm={() => run(() => adminApi.block(user.id, reason.trim()), `${user.name} foi bloqueado.`)}
            >
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="adm-block-reason">Motivo (opcional, só os admins veem)</label>
                <input
                  id="adm-block-reason"
                  type="text"
                  maxLength={300}
                  value={reason}
                  placeholder="Ex.: uso indevido"
                  onChange={(e) => setReason(e.target.value)}
                />
              </div>
            </ConfirmDeleteModal>
            <ConfirmDeleteModal
              open={confirm === 'logout'}
              onClose={() => setConfirm(null)}
              title="Desconectar aparelhos"
              message={`${user.name} sai de ${user.active_sessions === 1 ? 'um aparelho' : `${user.active_sessions} aparelhos`} e precisa entrar de novo com a senha. A conta continua ativa.`}
              confirmLabel="Desconectar"
              confirmingLabel="Desconectando..."
              confirmVariant="primary"
              onConfirm={() => run(() => adminApi.logoutAll(user.id), 'Aparelhos desconectados.')}
            />
            <ConfirmDeleteModal
              open={confirm === 'delete'}
              onClose={() => setConfirm(null)}
              title={`Excluir a conta de ${user.name}`}
              message="A conta é encerrada como se a própria pessoa a tivesse excluído: ela não entra mais e o e-mail fica livre para um novo cadastro. Esta ação não pode ser desfeita."
              confirmLabel="Excluir conta"
              onConfirm={async () => {
                await adminApi.remove(user.id);
                setConfirm(null);
                showSuccess('Conta excluída.');
                onChanged?.();
                onClose();
              }}
            />
          </>
        )
      }
    >
      {!user ? (
        loading ? (
          <div className="adm-user-head">
            <Skeleton width={56} height={56} radius={28} />
            <div style={{ flex: 1 }}>
              <Skeleton width={180} height={18} />
              <div style={{ height: 6 }} />
              <Skeleton width={240} height={13} />
            </div>
          </div>
        ) : null
      ) : (
        <div className="adm-user">
          <div className="adm-user-head">
            <UserAvatar className="adm-user-avatar" name={user.name} url={user.avatar_url} />
            <div className="adm-user-id">
              <div className="adm-user-name">
                {user.name}
                {isMe && <span className="adm-tag">você</span>}
              </div>
              <div className="adm-user-email">{user.email}</div>
              <div className="adm-user-tags">
                <span className={`adm-tag role-${user.role}`}>{ROLE_LABELS[user.role] || user.role}</span>
                <span className={`adm-tag status-${user.status}`}>{STATUS_LABELS[user.status]}</span>
              </div>
            </div>
            <div className="adm-user-role">
              <label htmlFor="adm-role">Papel</label>
              <Dropdown
                id="adm-role"
                value={user.role}
                disabled={isMe || busy}
                onChange={(e) => handleRole(e.target.value)}
              >
                {ROLE_OPTIONS.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </Dropdown>
              {isMe && <small>Outro admin pode mudar o seu.</small>}
            </div>
          </div>

          {blocked && (
            <div className="adm-alert">
              Bloqueado {timeAgo(user.blocked_at)}
              {user.blocked_reason ? ` · ${user.blocked_reason}` : ''}
            </div>
          )}

          <div className="adm-facts">
            <div>
              <span>Último acesso</span>
              <strong title={dateTime(user.last_seen_at)}>{timeAgo(user.last_seen_at)}</strong>
            </div>
            <div>
              <span>Último login</span>
              <strong title={dateTime(user.last_login_at)}>{timeAgo(user.last_login_at)}</strong>
            </div>
            <div>
              <span>Cadastro</span>
              <strong>{new Date(user.created_at).toLocaleDateString('pt-BR')}</strong>
            </div>
            <div>
              <span>Dias com acesso (30d)</span>
              <strong className="num">{user.access_days_30}</strong>
            </div>
          </div>

          <section className="adm-block">
            <h3>
              Acessos <small>{stats.access_days_90} dias nos últimos 90</small>
            </h3>
            <ActivityStrip activity={detail.activity} />
          </section>

          <section className="adm-block">
            <h3>Uso do app</h3>
            <div className="adm-usage">
              <div>
                <strong className="num">{stats.transactions}</strong>
                <span>lançamentos</span>
              </div>
              <div>
                <strong className="num">{stats.accounts}</strong>
                <span>contas</span>
              </div>
              <div>
                <strong className="num">{stats.friends}</strong>
                <span>amigos</span>
              </div>
              <div>
                <strong className="num">{stats.groups}</strong>
                <span>grupos</span>
              </div>
            </div>
          </section>

          <section className="adm-block">
            <h3>
              Aparelhos conectados <small>{detail.sessions.length}</small>
            </h3>
            {detail.sessions.length === 0 ? (
              <p className="adm-muted">Nenhum aparelho conectado agora.</p>
            ) : (
              <div className="adm-sessions">
                {detail.sessions.map((s) => {
                  const Icon = isPhone(s.device) ? IconPhone : IconMonitor;
                  return (
                    <div className="adm-session" key={s.id}>
                      <span className="adm-session-icon">
                        <Icon />
                      </span>
                      <div>
                        <div className="adm-session-title">{s.device}</div>
                        <div className="adm-session-sub">
                          {s.ip_address || 'IP desconhecido'} · entrou {timeAgo(s.created_at)}
                        </div>
                      </div>
                      <span className="adm-session-when">{timeAgo(s.last_used_at)}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {detail.log.length > 0 && (
            <section className="adm-block">
              <h3>Ações dos admins nesta conta</h3>
              <div className="adm-log-mini">
                {detail.log.map((entry) => (
                  <div key={entry.id}>
                    <span>
                      <b>{entry.actor?.name}</b> {describeAction(entry)}
                    </span>
                    <time title={dateTime(entry.created_at)}>{timeAgo(entry.created_at)}</time>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </ModalBase>
  );
}
