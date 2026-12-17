// Card "Base de usuários" do Painel admin: ativos, inativos, bloqueados, admins e contatos sem conta.
// Usado por: pages/admin/overview/AdminOverview.jsx

import { Link } from 'react-router-dom';
import Skeleton from '../../../../shared/components/feedback/Skeleton';

export default function UserBaseCard({ totals, loading }) {
  const t = totals;
  const rows = t
    ? [
        { key: 'active', label: 'Ativos (30 dias)', value: t.users - t.inactive - t.blocked, color: 'var(--teal)' },
        { key: 'inactive', label: 'Inativos', value: t.inactive, color: 'var(--ink-faint)', hint: 'Sem acesso há mais de 30 dias.' },
        { key: 'blocked', label: 'Bloqueados', value: t.blocked, color: 'var(--brick)' },
      ]
    : [];
  const total = t?.users || 0;

  return (
    <section className="card dv-card adm-card">
      <div className="dv-head">
        <h2 className="dv-title">Base de usuários</h2>
        <Link className="adm-head-link" to="/admin/usuarios">
          ver todos
        </Link>
      </div>
      <div className="adm-base">
        {loading ? (
          <Skeleton width="100%" height={120} radius={8} />
        ) : (
          <>
            <div className="adm-stack" aria-hidden="true">
              {rows.map((r) =>
                r.value > 0 ? <span key={r.key} style={{ flex: r.value, background: r.color }} title={`${r.label}: ${r.value}`} /> : null
              )}
            </div>
            {rows.map((r) => (
              <Link className="adm-base-row" key={r.key} to={`/admin/usuarios?status=${r.key}`} title={r.hint}>
                <i style={{ background: r.color }} />
                <span>{r.label}</span>
                <strong className="num">{r.value}</strong>
                <small className="num">{total ? Math.round((r.value / total) * 100) : 0}%</small>
              </Link>
            ))}
            <div className="adm-base-foot">
              <Link to="/admin/usuarios?status=admin">
                <strong className="num">{t.admins}</strong> {t.admins === 1 ? 'admin' : 'admins'}
              </Link>
              <span title="Pessoas adicionadas em despesas e grupos que ainda não criaram conta.">
                <strong className="num">{t.contacts_without_account}</strong> contatos sem conta
              </span>
              <span>
                <strong className="num">{t.deleted}</strong> {t.deleted === 1 ? 'conta excluída' : 'contas excluídas'} no período
              </span>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
