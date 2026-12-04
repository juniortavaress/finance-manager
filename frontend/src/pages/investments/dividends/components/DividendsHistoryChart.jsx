// Gráfico do histórico de dividendos recebidos por período.
// Usado por: pages/investments/dividends/Dividends.jsx

import { fmt, fmtCompact } from '../../../../shared/utils/format';
import { valuesHidden } from '../../../../shared/utils/privacy';
import { blurAfterPointer } from '../../../../shared/utils/dividends';
import ChartScrollContainer from '../../../../shared/components/charts/ChartScrollContainer';

const COL_WIDTH = 50;
const CHAR_WIDTH = 6.4; // largura de um caractere do rotulo (fonte monoespacada)
const MIN_WIDTH = 100;
const BAR_AREA = 210;

// Rotulo em cima da barra, sem o simbolo da moeda (que esta na dica ao passar o
// mouse). No anual sempre com centavos; no mensal, so' abaixo de 100.
// Respeita o modo "ocultar valores".
function barLabel({ key, total }) {
  if (valuesHidden()) return '••••';
  const yearly = key.length === 4;
  return yearly || total < 100 ? fmtCompact(total) : Math.round(total).toLocaleString('pt-BR');
}

/**
 * Historico de dividendos recebidos: uma barra por periodo (mes ou ano),
 * dividida pelas cores dos bancos. `periods` vem pronto de quem chama:
 * [{ key, label, fullLabel, total, parts: [{ id, color, value }] }].
 */
export default function DividendsHistoryChart({ periods, currency, onBarClick }) {
  const max = Math.max(...periods.map((p) => p.total), 1);
  // A coluna alarga conforme o maior rotulo, para valores vizinhos nao se tocarem.
  const longest = Math.max(...periods.map((p) => barLabel(p).length));
  const column = Math.max(COL_WIDTH, Math.ceil(longest * CHAR_WIDTH) + 12);
  const width = Math.max(periods.length * column, MIN_WIDTH);

  return (
    <ChartScrollContainer width={width} height={272}>
      <div className="dv-bars">
        {periods.map((p) => (
          <button
            type="button"
            key={p.key}
            className="dv-bar"
            title={`${p.fullLabel}: ${fmt(p.total, currency)}`}
            aria-label={`${p.fullLabel}: ${fmt(p.total, currency)}`}
            onClick={(e) => {
              blurAfterPointer(e);
              onBarClick(p.key);
            }}
          >
            <span className="dv-bar-total num">{barLabel(p)}</span>
            {p.parts.map((part, index) => (
              <span
                key={part.id}
                className={`dv-bar-part${index === 0 ? ' top' : ''}`}
                style={{ height: (part.value / max) * BAR_AREA, background: part.color }}
              />
            ))}
          </button>
        ))}
      </div>
      <div className="dv-bar-labels">
        {periods.map((p) => (
          <span key={p.key} className="num">
            {p.label}
          </span>
        ))}
      </div>
    </ChartScrollContainer>
  );
}
