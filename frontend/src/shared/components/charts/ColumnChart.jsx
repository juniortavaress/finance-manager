// Gráfico de colunas por período (mês ou ano): partes empilhadas ou lado a lado, com o total em cima.
// Usado por:
//   - pages/investments/dividends/Dividends.jsx
//   - pages/investments/movements/Movements.jsx
//   - pages/investments/portfolio/components/EvolutionCard.jsx

import { fmtCompact } from '../../utils/format';
import { valuesHidden } from '../../utils/privacy';
import ChartScrollContainer from './ChartScrollContainer';

const COL_WIDTH = 50;
const CHAR_WIDTH = 6.4; // largura de um caractere do rotulo (fonte monoespacada)
const MIN_WIDTH = 100;
const BAR_AREA = 210;

// Rotulo padrao em cima da barra, sem o simbolo da moeda (que esta na dica ao
// passar o mouse): no anual sempre com centavos; no mensal, so' abaixo de 100.
// Respeita o modo "ocultar valores".
function defaultTotalLabel({ key, total }) {
  if (valuesHidden()) return '••••';
  const yearly = key.length === 4;
  return yearly || total < 100 ? fmtCompact(total) : Math.round(total).toLocaleString('pt-BR');
}

// Tira o foco do botao depois de um clique com mouse/toque (o anel de foco so'
// fica para quem navega pelo teclado).
function blurAfterPointer(e) {
  if (e.detail > 0) e.currentTarget.blur();
}

/**
 * Uma coluna por periodo. `periods` vem pronto de quem chama:
 * [{ key, label, title, total, parts: [{ id, color, value }] }].
 * - `mode="stacked"`: as partes se empilham (a primeira fica no topo);
 *   `mode="grouped"`: ficam lado a lado (ex.: compras e vendas do mes).
 * - `activeKeys`: periodos destacados (fundo da coluna).
 * - `totalLabel(period)`: texto em cima da coluna; vazio esconde.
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
  const max = Math.max(
    ...periods.map((p) => (grouped ? Math.max(0, ...p.parts.map((part) => part.value)) : p.total)),
    1
  );
  // A coluna alarga conforme o maior rotulo, para valores vizinhos nao se tocarem.
  const longest = Math.max(0, ...periods.map((p) => String(totalLabel(p) || '').length));
  const column = Math.max(minColumn, Math.ceil(longest * CHAR_WIDTH) + 12);
  const width = Math.max(periods.length * column, MIN_WIDTH);

  return (
    <ChartScrollContainer width={width} height={272}>
      <div className="cc-bars">
        {periods.map((p) => (
          <button
            type="button"
            key={p.key}
            className={`cc-bar${activeKeys.includes(p.key) ? ' active' : ''}${onBarClick ? '' : ' static'}`}
            aria-label={p.title}
            tabIndex={onBarClick ? undefined : -1}
            onClick={(e) => {
              blurAfterPointer(e);
              onBarClick?.(p.key);
            }}
          >
            {/* A dica fica presa a barra (nao a coluna inteira), para aparecer colada nela. */}
            <span className="cc-stack" title={p.title}>
            <span className="cc-bar-total num">{totalLabel(p)}</span>
            {grouped ? (
              <span className="cc-group">
                {p.parts.map((part) => (
                  <span
                    key={part.id}
                    className="cc-group-part"
                    style={{ height: (part.value / max) * BAR_AREA, background: part.color }}
                  />
                ))}
              </span>
            ) : (
              p.parts.map((part, index) => (
                <span
                  key={part.id}
                  className={`cc-bar-part${index === 0 ? ' top' : ''}`}
                  style={{ height: (part.value / max) * BAR_AREA, background: part.color }}
                />
              ))
            )}
            </span>
          </button>
        ))}
      </div>
      <div className="cc-bar-labels">
        {periods.map((p) => (
          <span key={p.key} className={`num${activeKeys.includes(p.key) ? ' active' : ''}`}>
            {p.label}
          </span>
        ))}
      </div>
    </ChartScrollContainer>
  );
}
