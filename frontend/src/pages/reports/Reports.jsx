// Página Relatórios (/relatorios): catálogo dos relatórios, cada um para abrir no app ou exportar em PDF.
// Usado por:
//   - app/App.jsx
//   - app/pages.test.jsx

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { IconChart, IconDownload } from '../../shared/components/icons/index';
import { AREAS, AREA_LABEL, REPORTS } from './utils/catalog';

const PERIOD_TEXT = {
  range: 'Você escolhe o período',
  year: 'Você escolhe o ano-base',
  none: 'Você escolhe o grupo',
};

export default function Reports() {
  const [area, setArea] = useState('all');
  const list = REPORTS.filter((r) => area === 'all' || r.area === area);

  return (
    <div className="screen active">
      <div className="acct-topbar">
        <div className="bank-title">
          <div className="bank-logo acct-all-logo" style={{ width: 56, height: 56 }}>
            <IconChart />
          </div>
          <div>
            <h1>Relatórios</h1>
            <p className="page-sub">Abra na tela ou exporte em PDF, com a identidade do Atmos.</p>
          </div>
        </div>
      </div>

      <div className="rp-tabs" role="tablist">
        {AREAS.map((a) => (
          <button
            type="button"
            role="tab"
            aria-selected={area === a.key}
            key={a.key}
            className={`rp-tab${area === a.key ? ' on' : ''}`}
            onClick={() => setArea(a.key)}
          >
            {a.label}
          </button>
        ))}
      </div>

      <div className="rp-grid">
        {list.map((r) => {
          const Icon = r.icon;
          return (
            <div className="rp-card" key={r.id}>
              <div className="rp-card-head">
                <span className="rp-ic" style={{ background: r.color }}>
                  <Icon />
                </span>
                <div>
                  <h3>{r.title}</h3>
                  <span className="rp-area">{AREA_LABEL[r.area]}</span>
                </div>
              </div>
              <p className="rp-desc">{r.description}</p>
              <ul className="rp-in">
                {r.includes.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
              <div className="rp-foot">
                <span className="rp-period-text">{PERIOD_TEXT[r.period]}</span>
                <div className="rp-foot-actions">
                  <Link to={`/relatorios/${r.id}?pdf=1`} className="rp-btn ghost" title="Abrir e exportar em PDF">
                    <IconDownload /> PDF
                  </Link>
                  <Link to={`/relatorios/${r.id}`} className="rp-btn">
                    Abrir
                  </Link>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
