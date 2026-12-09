// Card "Evolução" da Carteira: patrimônio mês a mês (aportado + lucro) ou rentabilidade x CDI, num período escolhido no próprio card.
// Usado por: pages/investments/portfolio/Portfolio.jsx

import { useMemo, useState } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { fmt, monthLabel } from '../../../../shared/utils/format';
import { valuesHidden } from '../../../../shared/utils/privacy';
import { formatPercent } from '../../../../shared/utils/dividends';
import ColumnChart from '../../../../shared/components/charts/ColumnChart';
import ChartScrollContainer from '../../../../shared/components/charts/ChartScrollContainer';
import ChartTooltip from '../../../../shared/components/charts/ChartTooltip';
import { CHART_COLORS } from '../../../../shared/components/charts/theme';
import Skeleton from '../../../../shared/components/feedback/Skeleton';
import Dropdown from '../../../../shared/ui/dropdown/Dropdown';
import { EVOLUTION_PERIODS, equityOf, returnsSeries } from '../utils/portfolioReturns';

const CONTRIBUTED_COLOR = '#9FB3AE';
const LINE_COL_WIDTH = 56;

function signedPct(value) {
  return `${value >= 0 ? '+' : '−'}${formatPercent(Math.abs(value))}`;
}

// Total em cima da coluna, em milhares (o valor exato fica na dica).
function thousandsLabel({ total }) {
  if (valuesHidden()) return '••';
  return Math.round(total / 1000).toLocaleString('pt-BR');
}

function ReturnsChart({ series }) {
  // Ponto de partida do periodo (zero) antes do primeiro mes.
  const data = [
    { key: 'start', label: '', fullLabel: 'Início do período', portfolio: 0, cdi: series[0]?.cdi == null ? null : 0 },
    ...series.map((p) => ({
      key: `${p.year}-${p.month}`,
      label: monthLabel(p.month),
      fullLabel: `${monthLabel(p.month)} ${p.year}`,
      portfolio: p.portfolio,
      cdi: p.cdi,
    })),
  ];
  const labelByKey = Object.fromEntries(data.map((d) => [d.key, d.label]));
  const fullLabelByKey = Object.fromEntries(data.map((d) => [d.key, d.fullLabel]));
  const width = Math.max(data.length * LINE_COL_WIDTH, 100);

  return (
    <ChartScrollContainer width={width} height={220}>
      <ResponsiveContainer width="100%" height={220}>
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke={CHART_COLORS.line} />
          <XAxis
            dataKey="key"
            tickFormatter={(key) => labelByKey[key] ?? key}
            tick={{ fontFamily: 'IBM Plex Mono', fontSize: 10.5, fill: CHART_COLORS.inkFaint }}
            axisLine={{ stroke: CHART_COLORS.line }}
            tickLine={false}
          />
          <YAxis
            width={44}
            tickFormatter={(v) => `${Math.round(v)}%`}
            tick={{ fontFamily: 'IBM Plex Mono', fontSize: 10, fill: CHART_COLORS.inkFaint }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            content={<ChartTooltip formatter={signedPct} labelFormatter={(key) => fullLabelByKey[key] ?? key} />}
            cursor={{ stroke: CHART_COLORS.inkFaint, strokeWidth: 1 }}
          />
          <Line type="monotone" dataKey="cdi" name="CDI" stroke={CHART_COLORS.inkFaint} strokeWidth={1.8} strokeDasharray="5 4" dot={false} connectNulls />
          <Line type="monotone" dataKey="portfolio" name="Sua carteira" stroke={CHART_COLORS.gold} strokeWidth={2.6} dot={false} />
        </LineChart>
      </ResponsiveContainer>
    </ChartScrollContainer>
  );
}

/**
 * `evolution`: serie mensal do backend ({ year, month, current, cash, contributed, cdi }),
 * sempre em BRL. O periodo escolhido aqui vale so' para este card.
 */
export default function EvolutionCard({ evolution, loading }) {
  const [view, setView] = useState('equity');
  const [periodKey, setPeriodKey] = useState('12m');
  const period = EVOLUTION_PERIODS.find((p) => p.key === periodKey);
  const indices = useMemo(() => period.months(evolution, new Date()), [period, evolution]);

  const columns = indices.map((i) => {
    const point = evolution[i];
    const equity = equityOf(point);
    const contributed = Math.min(point.contributed, equity);
    const profit = equity - point.contributed;
    const name = `${monthLabel(point.month)} ${point.year}`;
    return {
      key: `${point.year}-${point.month}`,
      label: `${monthLabel(point.month).toLowerCase()}${periodKey === 'all' && point.month === 1 ? `/${String(point.year).slice(2)}` : ''}`,
      title: `${name}: patrimônio ${fmt(equity)}, aportado ${fmt(point.contributed)}, lucro ${fmt(profit)}`,
      total: equity,
      parts: [
        { id: 'profit', color: CHART_COLORS.gold, value: Math.max(profit, 0) },
        { id: 'contributed', color: CONTRIBUTED_COLOR, value: Math.max(contributed, 0) },
      ],
    };
  });

  const series = useMemo(() => returnsSeries(evolution, indices), [evolution, indices]);
  const last = series[series.length - 1];
  const gap = last && last.cdi != null ? last.portfolio - last.cdi : null;

  return (
    <section className="card dv-card iv-evolution">
      <div className="dv-head">
        <h2 className="dv-title">Evolução</h2>
        <div className="iv-head-tools">
          <Dropdown className="iv-period-select" value={periodKey} onChange={(e) => setPeriodKey(e.target.value)} aria-label="Período">
            {EVOLUTION_PERIODS.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </Dropdown>
          <div className="dv-toggle">
            <button type="button" className={view === 'equity' ? 'active' : ''} onClick={() => setView('equity')}>
              Patrimônio
            </button>
            <button type="button" className={view === 'returns' ? 'active' : ''} onClick={() => setView('returns')}>
              Rentabilidade × CDI
            </button>
          </div>
        </div>
      </div>
      <div className="dv-chart">
        {loading ? (
          <Skeleton width="100%" height={250} radius={8} />
        ) : indices.length === 0 ? (
          <div className="empty-state">Sem histórico neste período.</div>
        ) : view === 'equity' ? (
          <>
            <ColumnChart periods={columns} totalLabel={thousandsLabel} />
            <div className="iv-legend">
              <span><i style={{ background: CONTRIBUTED_COLOR }} />Aportado</span>
              <span><i style={{ background: CHART_COLORS.gold }} />Lucro</span>
              <span className="iv-legend-note">valores em milhares de R$</span>
            </div>
          </>
        ) : (
          <>
            <div className="iv-returns-summary">
              <span>
                Sua carteira <b className="num" style={{ color: 'var(--gold)' }}>{last ? signedPct(last.portfolio) : '—'}</b>
              </span>
              <span>
                CDI <b className="num">{last?.cdi != null ? signedPct(last.cdi) : '—'}</b>
              </span>
              {gap != null && (
                <span className={`iv-returns-gap ${gap >= 0 ? 'up' : 'down'}`}>
                  {Math.abs(gap) < 0.05
                    ? 'empatada com o CDI'
                    : `${formatPercent(Math.abs(gap)).replace('%', ' p.p.')} ${gap > 0 ? 'acima' : 'abaixo'} do CDI`}
                </span>
              )}
            </div>
            <ReturnsChart series={series} />
            <div className="iv-legend">
              <span><i className="line" style={{ background: CHART_COLORS.gold }} />Sua carteira (aportes não contam como ganho)</span>
              <span><i className="line dashed" />CDI</span>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
