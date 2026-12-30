// Faixa "Investimentos" do Dashboard: patrimônio, aportes, dividendos e valorização do mês, com link para a Carteira.
// Usado por:
//   - pages/dashboard/components/MonthView.jsx
//   - pages/dashboard/components/YearView.jsx

import { Link } from 'react-router-dom';
import { dividendsApi, investmentsApi } from '../../../api/resources';
import { useFetch } from '../../../shared/hooks/useFetch';
import { fmt } from '../../../shared/utils/format';
import Skeleton from '../../../shared/components/feedback/Skeleton';
import { yearInvestments } from '../../../shared/utils/yearInvestments';
import { IconChevronDown } from '../../../shared/components/icons/index';

const equityOf = (p) => (p ? (p.current || 0) + (p.cash || 0) : 0);

function signed(value) {
  return `${value >= 0 ? '+' : '−'} ${fmt(Math.abs(value))}`;
}

/** Sem `month`, mostra o ano inteiro. */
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

  const yearly = month ? null : yearInvestments(evolution, dividendsData?.by_month || [], year);

  const items = month ? [
    { label: 'Patrimônio', value: fmt(equityOf(shown)), detail: shown ? `lucro total ${signed(totalProfit)}` : '' },
    { label: 'Aportado no mês', value: fmt(contributed), detail: 'o que saiu do banco para investir' },
    { label: 'Dividendos no mês', value: fmt(dividends), detail: 'proventos recebidos', tone: 'gold' },
    {
      label: 'Valorização no mês',
      value: signed(growth),
      detail: point && before ? 'quanto a carteira rendeu no mês' : 'sem o mês anterior para comparar',
      tone: growth >= 0 ? 'pos' : 'neg',
    },
  ] : [
    { label: 'Patrimônio', value: fmt(yearly?.end || 0), detail: `começou o ano em ${fmt(yearly?.start || 0)}` },
    { label: 'Aportado no ano', value: fmt(yearly?.contributed || 0), detail: 'o que saiu do banco para investir' },
    {
      label: 'Dividendos no ano',
      value: fmt(yearly?.dividends || 0),
      detail: `média de ${fmt((yearly?.dividends || 0) / (yearly?.months.length || 1))} por mês`,
      tone: 'gold',
    },
    {
      label: 'Valorização no ano',
      value: signed(yearly?.growth || 0),
      detail: 'quanto a carteira rendeu no ano',
      tone: (yearly?.growth || 0) >= 0 ? 'pos' : 'neg',
    },
  ];

  return (
    <section className="card dv-card dash-card dash-invest">
      <div className="dv-head">
        <h2 className="dv-title">Investimentos</h2>
        <Link to="/investimentos" className="dash-link">
          Carteira
          <IconChevronDown aria-hidden="true" className="dash-link-icon" />
        </Link>
      </div>
      <div className="dash-invest-grid">
        {items.map((item) => (
          <div className="dash-invest-item" key={item.label}>
            <span className="dash-invest-label">{item.label}</span>
            {evoLoading || (item.tone === 'gold' && divLoading) ? (
              <Skeleton width={120} height={22} />
            ) : (
              <>
                <span className={`dash-invest-value num ${item.tone || ''}`}>{item.value}</span>
                {item.detail && <span className="dash-invest-detail">{item.detail}</span>}
              </>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
