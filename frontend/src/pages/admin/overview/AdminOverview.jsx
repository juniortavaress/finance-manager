// Página Painel do admin (/admin): usuários, acessos e cadastros no período, aparelhos e quem mais usa.
// Usado por: app/App.jsx

import { useState } from 'react';
import { adminApi } from '../../../api/resources';
import { useFetch } from '../../../shared/hooks/useFetch';
import Skeleton from '../../../shared/components/feedback/Skeleton';
import EmptyState from '../../../shared/components/feedback/EmptyState';
import UserAvatar from '../../../shared/components/layout/UserAvatar';
import { IconActivity, IconMonitor, IconUserPlus, IconUsers } from '../../../shared/components/icons/index';
import AdminUserModal from '../../../shared/ui/modals/admin/AdminUserModal';
import { timeAgo, variation } from '../../../shared/utils/admin';
import AccessChart from './components/AccessChart';
import UserBaseCard from './components/UserBaseCard';

const PERIODS = [
  [7, '7 dias'],
  [30, '30 dias'],
  [90, '90 dias'],
  [365, '12 meses'],
];

function StatCard({ label, value, detail, detailClass = '', stripe, loading }) {
  return (
    <div className="card stat-card" style={{ '--stripe': stripe }}>
      <div className="label">{label}</div>
      {loading ? <Skeleton width={70} height={24} /> : <div className="value num">{value}</div>}
      {!loading && detail && <div className={`delta ${detailClass}`}>{detail}</div>}
    </div>
  );
}

function deltaProps(current, previous, label) {
  const pct = variation(current, previous);
  if (pct === null) return { detail: 'nenhum no período anterior' };
  return {
    detail: `${pct < 0 ? '▼' : '▲'} ${Math.abs(pct).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}% ${label}`,
    detailClass: pct < 0 ? 'down' : 'up',
  };
}

function PeopleCard({ title, icon, empty, people, loading, side, onOpen }) {
  return (
    <section className="card dv-card adm-card">
      <div className="dv-head">
        <h2 className="dv-title">{title}</h2>
      </div>
      <div className="adm-people">
        {loading ? (
          [0, 1, 2].map((i) => (
            <div className="adm-person" key={i}>
              <Skeleton width={34} height={34} radius={17} />
              <Skeleton width="60%" height={14} />
            </div>
          ))
        ) : people.length === 0 ? (
          <EmptyState icon={icon} title={empty} subtitle="Troque o período para ver mais." />
        ) : (
          people.map((p) => (
            <button type="button" className="adm-person" key={p.id} onClick={() => onOpen(p.id)}>
              <UserAvatar className="adm-avatar" name={p.name} url={p.avatar_url} />
              <span className="adm-person-text">
                <span className="t1">{p.name}</span>
                <span className="t2">{p.email}</span>
              </span>
              <span className="adm-person-side">{side(p)}</span>
            </button>
          ))
        )}
      </div>
    </section>
  );
}

function DevicesCard({ devices, loading }) {
  const max = Math.max(1, ...devices.map((d) => d.count));
  return (
    <section className="card dv-card adm-card">
      <div className="dv-head">
        <h2 className="dv-title">Aparelhos</h2>
      </div>
      <div className="adm-bars">
        {loading ? (
          <Skeleton width="100%" height={120} radius={8} />
        ) : devices.length === 0 ? (
          <EmptyState icon={IconMonitor} title="Nenhum aparelho no período" subtitle="Troque o período para ver mais." />
        ) : (
          devices.map((d) => (
            <div className="adm-bar" key={d.label}>
              <span className="adm-bar-label">{d.label}</span>
              <span className="adm-bar-track">
                <span style={{ width: `${(d.count / max) * 100}%` }} />
              </span>
              <span className="adm-bar-val num">{d.count}</span>
            </div>
          ))
        )}
      </div>
    </section>
  );
}

export default function AdminOverview() {
  const [days, setDays] = useState(30);
  const [openUserId, setOpenUserId] = useState(null);
  const { data, loading, reload } = useFetch((signal) => adminApi.overview(days, signal), [days], { cacheKey: 'admin.overview' });
  const t = data?.days === days ? data.totals : null;
  const busy = loading && !t;
  const periodLabel = PERIODS.find(([d]) => d === days)[1];
  const vsLabel = 'vs período anterior';

  return (
    <div className="screen active">
      <div className="acct-topbar">
        <div className="bank-title">
          <div className="bank-logo acct-all-logo" style={{ width: 56, height: 56 }}>
            <IconActivity />
          </div>
          <div>
            <h1>Painel</h1>
            <p className="page-sub">Como o Atmos está sendo usado.</p>
          </div>
        </div>
        <div className="acct-side">
          <div className="dv-toggle adm-period" role="group" aria-label="Período">
            {PERIODS.map(([value, label]) => (
              <button type="button" key={value} className={days === value ? 'active' : ''} aria-pressed={days === value} onClick={() => setDays(value)}>
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-4" style={{ marginBottom: 20 }}>
        <StatCard
          label="Usuários"
          value={t?.users}
          stripe="#0F5C5C"
          loading={busy}
          detail={t && `${t.signups} ${t.signups === 1 ? 'novo' : 'novos'} em ${periodLabel}`}
        />
        <StatCard
          label={`Ativos em ${periodLabel}`}
          value={t?.active}
          stripe="#C0912F"
          loading={busy}
          {...(t ? deltaProps(t.active, t.active_prev, vsLabel) : {})}
        />
        <StatCard
          label="Ativos hoje"
          value={t?.active_today}
          stripe="#3D7A8C"
          loading={busy}
          detail={t && `${t.active_7d} na semana · ${t.active_30d} no mês`}
        />
        <StatCard
          label={`Lançamentos em ${periodLabel}`}
          value={t?.transactions?.toLocaleString('pt-BR')}
          stripe="#A6432C"
          loading={busy}
          {...(t ? deltaProps(t.transactions, t.transactions_prev, vsLabel) : {})}
        />
      </div>

      <section className="card dv-card" style={{ marginBottom: 20 }}>
        <div className="dv-head">
          <h2 className="dv-title">Acessos e cadastros</h2>
          <div className="adm-legend">
            <span>
              <i className="teal" /> Acessaram
            </span>
            <span>
              <i className="gold" /> Cadastros
            </span>
          </div>
        </div>
        <div className="dv-chart">
          {busy ? (
            <Skeleton width="100%" height={240} radius={8} />
          ) : (
            <AccessChart series={data.series} granularity={data.granularity} />
          )}
        </div>
      </section>

      <div className="adm-columns">
        <UserBaseCard totals={t} loading={busy} />
        <DevicesCard devices={t ? data.devices : []} loading={busy} />
        <PeopleCard
          title="Quem mais usou"
          icon={IconUsers}
          empty="Ninguém acessou no período"
          people={t ? data.most_active : []}
          loading={busy}
          side={(p) => `${p.days} ${p.days === 1 ? 'dia' : 'dias'}`}
          onOpen={setOpenUserId}
        />
        <PeopleCard
          title="Cadastros recentes"
          icon={IconUserPlus}
          empty="Nenhum cadastro ainda"
          people={t ? data.recent_signups : []}
          loading={busy}
          side={(p) => timeAgo(p.created_at)}
          onOpen={setOpenUserId}
        />
      </div>

      <AdminUserModal userId={openUserId} onClose={() => setOpenUserId(null)} onChanged={reload} />
    </div>
  );
}
