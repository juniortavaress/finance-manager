// Gráfico de colunas por período (mês ou ano): partes empilhadas ou lado a lado, com o total em cima.
// Usado por:
//   - pages/investments/dividends/Dividends.jsx
//   - pages/investments/movements/Movements.jsx
//   - pages/investments/portfolio/components/EvolutionCard.jsx

import { Bar, BarChart, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fmtCompact } from '../../utils/format';
import { valuesHidden } from '../../utils/privacy';
import ChartScrollContainer from './ChartScrollContainer';
import { CHART_COLORS } from './theme';
import { seriesAnimation } from './animation';

const COL_WIDTH = 50;
const CHAR_WIDTH = 6.4; // largura de um caractere do rotulo (fonte monoespacada)
const MIN_WIDTH = 100;
const HEIGHT = 272;

// Rotulo padrao em cima da barra, sem o simbolo da moeda (que esta na dica):
// no anual sempre com centavos; no mensal, so' abaixo de 100. Respeita "ocultar valores".
function defaultTotalLabel({ key, total }) {
  if (valuesHidden()) return '••••';
  const yearly = key.length === 4;
  return yearly || total < 100 ? fmtCompact(total) : Math.round(total).toLocaleString('pt-BR');
}

/** Dica da coluna: o `title` do periodo, uma linha por "\n" e rotulo/valor separados por "\t". */
function PeriodTooltip({ active, payload }) {
  const period = active && payload?.[0]?.payload;
  if (!period?.title) return null;
  const [head, ...rows] = period.title.split('\n');
  return (
    <div className="chart-tooltip">
      <div className="chart-tooltip-label">{head}</div>
      {rows.map((row) => {
        const [name, value] = row.split('\t');
        return (
          <div className="chart-tooltip-row" key={row}>
            <span className="chart-tooltip-name">{name}</span>
            {value && <span className="chart-tooltip-val num">{value}</span>}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Uma coluna por periodo. `periods` vem pronto de quem chama:
 * [{ key, label, title, total, parts: [{ id, color, value }] }].
 * - `mode="stacked"`: as partes se empilham (a primeira fica no topo);
 *   `mode="grouped"`: ficam lado a lado (ex.: compras e vendas do mes).
 * - `activeKeys`: periodos destacados (fundo da coluna).
 * - `totalLabel(period)`: texto em cima da coluna; vazio esconde.
 * As barras crescem de baixo ao aparecer e quando os valores mudam.
 */
export default function ColumnChart({
  periods,
  mode = 'stacked',
  activeKeys = [],
  onBarClick,
  totalLabel = defaultTotalLabel,
  minColumn = COL_WIDTH,
}) {
  const grouped = mode === 'grouped';

  // Uma serie por parte (id), com a cor da primeira vez que aparece.
  const series = [];
  const seen = new Set();
  periods.forEach((p) =>
    p.parts.forEach((part) => {
      if (!seen.has(part.id)) {
        seen.add(part.id);
        series.push({ id: String(part.id), color: part.color });
      }
    })
  );
  const data = periods.map((p) => ({
    ...Object.fromEntries(p.parts.map((part) => [String(part.id), part.value])),
    key: p.key,
    label: p.label,
    title: p.title,
    total: p.total,
    period: p,
  }));

  // A coluna alarga conforme o maior rotulo, para valores vizinhos nao se tocarem.
  const longest = Math.max(0, ...periods.map((p) => String(totalLabel(p) || '').length));
  const column = Math.max(minColumn, Math.ceil(longest * CHAR_WIDTH) + 12);
  const width = Math.max(periods.length * column, MIN_WIDTH);

  // Fundo da coluna: destaca os periodos escolhidos.
  const background = ({ x, y, width: w, height: h, index }) =>
    activeKeys.includes(data[index]?.key) ? (
      <rect x={x} y={y} width={w} height={h} rx={6} style={{ fill: 'var(--teal-soft)' }} />
    ) : (
      <rect x={x} y={y} width={w} height={h} fill="transparent" />
    );

  // Empilhado: a primeira parte fica no topo, entao desenha de baixo para cima ao contrario.
  const ordered = grouped ? series : [...series].reverse();

  // O total vai em cima da parte mais alta da coluna: o topo da pilha (ultima parte com valor)
  // ou, lado a lado, a maior barra. Barra de altura zero nao ganha rotulo no Recharts.
  const labelOwner = data.map((row) => {
    const withValue = ordered.filter((sr) => (row[sr.id] || 0) > 0);
    if (!withValue.length) return null;
    if (!grouped) return withValue[withValue.length - 1].id;
    return withValue.reduce((best, sr) => (row[sr.id] > row[best.id] ? sr : best)).id;
  });

  const labelFor = (seriesId) => ({ x, y, width: w, index }) => {
    if (labelOwner[index] !== seriesId) return null;
    const text = totalLabel(data[index].period);
    if (!text) return null;
    return (
      <text x={x + w / 2} y={y - 6} textAnchor="middle" className="num" fontSize={11} style={{ fill: 'var(--ink)' }}>
        {text}
      </text>
    );
  };

  const tick = ({ x, y, payload }) => {
    const on = activeKeys.includes(payload.value);
    return (
      <text
        x={x}
        y={y + 12}
        textAnchor="middle"
        className="num"
        fontSize={10.5}
        fontWeight={on ? 600 : 400}
        style={{ fill: on ? 'var(--teal)' : 'var(--ink-soft)' }}
      >
        {data.find((d) => d.key === payload.value)?.label}
      </text>
    );
  };

  return (
    <ChartScrollContainer width={width} height={HEIGHT}>
      {/* Ocupa a largura do cartao; com muitos periodos passa dela e rola. */}
      <ResponsiveContainer width="100%" height={HEIGHT}>
      <BarChart
        data={data}
        margin={{ top: 22, right: 0, bottom: 0, left: 0 }}
        barCategoryGap={6}
        barGap={3}
        // Pelo indice: com xAxisId proprio o Recharts devolve o numero da coluna em activeLabel, nao a chave.
        onClick={(state) => {
          const key = data[Number(state?.activeTooltipIndex)]?.key;
          if (key != null) onBarClick?.(key);
        }}
        style={{ cursor: onBarClick ? 'pointer' : 'default' }}
      >
        <XAxis dataKey="key" xAxisId="main" tick={tick} tickLine={false} axisLine={{ stroke: CHART_COLORS.line }} interval={0} />
        <YAxis hide domain={[0, 'dataMax']} />
        <Tooltip content={<PeriodTooltip />} cursor={{ fill: 'var(--bg)', radius: 6 }} isAnimationActive={false} />
        {ordered.map((s, i) => (
          <Bar
            key={s.id}
            xAxisId="main"
            dataKey={s.id}
            stackId={grouped ? undefined : 'stack'}
            fill={s.color}
            maxBarSize={grouped ? 16 : 34}
            radius={grouped ? [3, 3, 0, 0] : i === ordered.length - 1 ? [4, 4, 0, 0] : 0}
            background={i === 0 ? background : undefined}
            {...seriesAnimation(grouped ? i * 80 : i * 120)}
          >
            <LabelList content={labelFor(s.id)} />
          </Bar>
        ))}
      </BarChart>
      </ResponsiveContainer>
    </ChartScrollContainer>
  );
}
