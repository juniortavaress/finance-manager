// Faixa "Investimentos" do Novo dashboard: patrimônio, aportes, dividendos e valorização do mês, com link para a Carteira.
// Usado por: pages/new-dashboard/NewDashboard.jsx

import { Link } from 'react-router-dom';
import { dividendsApi, investmentsApi } from '../../../api/resources';
import { useFetch } from '../../../shared/hooks/useFetch';
import { fmt } from '../../../shared/utils/format';
import Skeleton from '../../../shared/components/feedback/Skeleton';
import { IconChevronDown } from '../../../shared/components/icons/index';

const equityOf = (p) => (p ? (p.current || 0) + (p.cash || 0) : 0);

function signed(value) {
  return `${value >= 0 ? '+' : '−'} ${fmt(Math.abs(value))}`;
}

export default function InvestmentsStrip({ year, month }) {
  // Mesma chave de cache da Carteira: a evolução já carregada lá aparece na hora.
  const { data: evolutionData, initialLoading: evoLoading } = useFetch(
    (signal) => investmentsApi.profitEvolution(null, signal),
    [null],
    { cacheKey: 'investments.profit' }
  );
  const { data: dividendsData, initialLoading: divLoading } = useFetch((signal) => dividendsApi.summary({}, signal), [], {
    cacheKey: 'dash.dividends',
  });

  const evolution = evolutionData?.evolution || [];
  const index = evolution.findIndex((p) => p.year === year && p.month === month);
  const point = index >= 0 ? evolution[index] : null;
  const before = index > 0 ? evolution[index - 1] : null;
  if (!evoLoading && evolution.length === 0) return null;

  const contributed = point && before ? point.contributed - before.contributed : point?.contributed || 0;
  // O dividendo cai no caixa da corretora, que ja' faz parte do patrimonio: a
  // variacao do patrimonio menos os aportes e' o ganho do mes com os dividendos.
  const growth = point && before ? equityOf(point) - equityOf(before) - contributed : 0;
  const dividends = (dividendsData?.by_month || []).find((m) => m.year === year && m.month === month)?.total || 0;
  const shown = point || evolution[evolution.length - 1];
  const totalProfit = shown ? equityOf(shown) - shown.contributed : 0;

  const items = [
    { label: 'Patrimônio', value: fmt(equityOf(shown)), detail: shown ? `lucro total ${signed(totalProfit)}` : '' },
    { label: 'Aportado no mês', value: fmt(contributed), detail: 'o que saiu do banco para investir' },
    { label: 'Dividendos no mês', value: fmt(dividends), detail: 'proventos recebidos', tone: 'gold' },
    {
      label: 'Valorização no mês',
      value: signed(growth),
      detail: point && before ? `com os dividendos, sem contar os aportes` : 'sem o mês anterior para comparar',
      tone: growth >= 0 ? 'pos' : 'neg',
    },
  ];

  return (
    <section className="card dv-card nd-card nd-invest">
      <div className="dv-head">
        <h2 className="dv-title">Investimentos</h2>
        <Link to="/investimentos" className="nd-link">
          Carteira
          <IconChevronDown aria-hidden="true" className="nd-link-icon" />
        </Link>
      </div>
      <div className="nd-invest-grid">
        {items.map((item) => (
          <div className="nd-invest-item" key={item.label}>
            <span className="nd-invest-label">{item.label}</span>
            {evoLoading || (item.tone === 'gold' && divLoading) ? (
              <Skeleton width={120} height={22} />
            ) : (
              <>
                <span className={`nd-invest-value num ${item.tone || ''}`}>{item.value}</span>
                {item.detail && <span className="nd-invest-detail">{item.detail}</span>}
              </>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
