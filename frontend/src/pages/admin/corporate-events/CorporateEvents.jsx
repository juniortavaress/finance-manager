// Página Eventos societários do admin (/admin/eventos): desdobramentos, grupamentos e incorporações do mercado.
// Usado por: app/App.jsx

import { useMemo, useState } from 'react';
import { marketDataApi } from '../../../api/resources';
import { useFetch } from '../../../shared/hooks/useFetch';
import { useToast } from '../../../shared/ui/toast/ToastContext';
import { usePageActions } from '../../../shared/components/quick-actions/PageActions';
import EmptyState from '../../../shared/components/feedback/EmptyState';
import Skeleton from '../../../shared/components/feedback/Skeleton';
import { IconSearch, IconTrash, IconTrendUp } from '../../../shared/components/icons/index';
import MarketCorporateEventModal from '../../../shared/ui/modals/admin/MarketCorporateEventModal';
import ConfirmDeleteModal from '../../../shared/ui/modals/shared/ConfirmDeleteModal';
import { fmtDateFull } from '../../../shared/utils/format';

const TABS = [
  ['', 'Todos'],
  ['split', 'Desdobramentos'],
  ['merger', 'Incorporações'],
];

// Proporcao 2 = cada acao vira 2 (desdobramento); 0,5 = 2 viram 1 (grupamento).
function ratioText(ev) {
  const r = Number(ev.ratio);
  const n = (v) => v.toLocaleString('pt-BR', { maximumFractionDigits: 6 });
  if (ev.type === 'merger') return `1 ${ev.source_code} → ${n(r)} ${ev.target_code}`;
  if (r >= 1) return `Desdobramento 1 → ${n(r)}`;
  return `Grupamento ${n(1 / r)} → 1`;
}

export default function CorporateEvents() {
  const { showSuccess } = useToast();
  const { data, loading, reload } = useFetch((signal) => marketDataApi.listCorporateEvents(signal), [], {
    cacheKey: 'admin.events',
  });
  const [type, setType] = useState('');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [removing, setRemoving] = useState(null);

  usePageActions([{ key: 'new-market-event', label: 'Novo evento societário', icon: IconTrendUp, onSelect: () => setModalOpen(true) }]);

  const events = useMemo(() => data?.market_corporate_events || [], [data]);
  const term = search.trim().toUpperCase();
  const visible = events.filter(
    (ev) =>
      (!type || ev.type === type) &&
      (!term || ev.target_code.includes(term) || (ev.source_code || '').includes(term) || (ev.note || '').toUpperCase().includes(term))
  );
  const countOf = (key) => (key ? events.filter((ev) => ev.type === key).length : events.length);

  async function confirmRemove() {
    await marketDataApi.removeCorporateEvent(removing.id);
    setRemoving(null);
    showSuccess('Evento removido.');
    reload();
  }

  return (
    <div className="screen active">
      <div className="acct-topbar">
        <div className="bank-title">
          <div className="bank-logo acct-all-logo" style={{ width: 56, height: 56 }}>
            <IconTrendUp />
          </div>
          <div>
            <h1>Eventos societários</h1>
            <p className="page-sub">Desdobramentos, grupamentos e incorporações aplicados às carteiras de todos.</p>
          </div>
        </div>
      </div>

      <div className="bank-tabs adm-tabs">
        <div className="adm-tab-list">
          {TABS.map(([key, label]) => (
            <button type="button" key={key || 'all'} className={`bank-tab${type === key ? ' active' : ''}`} onClick={() => setType(key)}>
              {label}
              <span className="bank-tab-count num">{countOf(key)}</span>
            </button>
          ))}
        </div>
        <div className="bank-tools">
          <div className="bank-search">
            <label>
              <IconSearch aria-hidden="true" />
              <input type="text" placeholder="Buscar código" aria-label="Buscar código" value={search} onChange={(e) => setSearch(e.target.value)} />
            </label>
          </div>
        </div>
      </div>

      <div className="card adm-list">
        {loading && !data ? (
          [0, 1, 2].map((i) => (
            <div className="adm-row static" key={i}>
              <Skeleton width={36} height={36} radius={8} />
              <span className="adm-row-main">
                <Skeleton width={180} height={14} />
              </span>
            </div>
          ))
        ) : visible.length === 0 ? (
          <EmptyState
            icon={IconTrendUp}
            title={events.length ? 'Nenhum evento encontrado' : 'Nenhum evento registrado'}
            subtitle={events.length ? 'Troque o tipo ou a busca.' : 'Registre um desdobramento ou incorporação pelo botão +.'}
          />
        ) : (
          visible.map((ev) => (
            <div className="adm-row static" key={ev.id}>
              <span className={`adm-event-code ${ev.type}`}>{ev.target_code}</span>
              <span className="adm-row-main">
                <span className="t1">
                  {ratioText(ev)}
                  <span className={`adm-tag ${ev.type === 'merger' ? 'status-inactive' : 'role-admin'}`}>
                    {ev.type === 'merger' ? 'Incorporação' : 'Desdobramento/Grupamento'}
                  </span>
                </span>
                <span className="t2">{ev.note || 'Sem observação'}</span>
              </span>
              <span className="adm-col adm-col-date adm-col-keep">
                <small>Data</small>
                {fmtDateFull(ev.date)}
              </span>
              <button type="button" className="iv-ghost danger" aria-label="Remover" onClick={() => setRemoving(ev)}>
                <IconTrash />
              </button>
            </div>
          ))
        )}
      </div>

      <MarketCorporateEventModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSaved={() => {
          setModalOpen(false);
          reload();
        }}
      />
      <ConfirmDeleteModal
        open={!!removing}
        onClose={() => setRemoving(null)}
        onConfirm={confirmRemove}
        title="Remover evento"
        message={removing ? `Remover o evento de ${removing.target_code}? As carteiras com esse código voltam a ser calculadas sem ele.` : ''}
        confirmLabel="Remover"
        confirmingLabel="Removendo..."
      />
    </div>
  );
}
