// Peças de um relatório no papel: seção numerada, cartões de resumo, tabela, barras e gráfico mensal.
// Usado por:
//   - pages/reports/components/reports/FriendsReport.jsx
//   - pages/reports/components/reports/OverviewReport.jsx
//   - pages/reports/components/reports/PortfolioReport.jsx
//   - pages/reports/components/reports/StatementReport.jsx
//   - pages/reports/components/reports/TaxReport.jsx

import { fmt } from '../../../shared/utils/format';

export function Section({ n, title, aside, children }) {
  return (
    <section className="rv-sec">
      <div className="rv-h">
        <h3>
          {n != null && <span className="rv-n">{String(n).padStart(2, '0')}</span>}
          {title}
        </h3>
        {aside && <span>{aside}</span>}
      </div>
      {children}
    </section>
  );
}

/** Bloco dentro de uma seção (ex.: uma corretora ou um banco), marcado com a cor dele. */
export function Group({ title, color, aside, children }) {
  return (
    <div className="rv-group" style={{ '--g': color || '#0F5C5C' }}>
      <div className="rv-group-h">
        {title}
        {aside && <span>{aside}</span>}
      </div>
      {children}
    </div>
  );
}

/** Agrupa uma lista já ordenada pela chave, mantendo a ordem: [{ key, items }]. */
export function groupBy(rows, keyOf) {
  const out = [];
  rows.forEach((r) => {
    const key = keyOf(r);
    const last = out[out.length - 1];
    if (last && last.key === key) last.items.push(r);
    else out.push({ key, items: [r] });
  });
  return out;
}

/** items: [{ label, value, note, color }] (value já formatado). */
export function Kpis({ items }) {
  return (
    <div className="rv-sum">
      {items.map((k) => (
        <div className="rv-k" key={k.label} style={{ '--c': k.color || '#0F5C5C' }}>
          <div className="rv-klab">{k.label}</div>
          <div className="rv-kval">{k.value}</div>
          {k.note && <div className="rv-knote">{k.note}</div>}
        </div>
      ))}
    </div>
  );
}

/** columns: [{ key, label, align?, render?(row) }]; total: linha extra no fim. */
export function DataTable({ columns, rows, total, empty = 'Nada no período.' }) {
  if (!rows.length) return <p className="rv-empty">{empty}</p>;
  return (
    <div className="rv-tw">
      <table className="rv-t">
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} className={c.align === 'left' ? 'l' : ''}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={row.id ?? i}>
              {columns.map((c) => (
                <td key={c.key} className={c.align === 'left' ? 'l' : ''}>
                  {c.render ? c.render(row) : row[c.key]}
                </td>
              ))}
            </tr>
          ))}
          {total && (
            <tr className="tot">
              {columns.map((c) => (
                <td key={c.key} className={c.align === 'left' ? 'l' : ''}>
                  {total[c.key] ?? ''}
                </td>
              ))}
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

/** Barras horizontais: items [{ label, value, color, text }]. */
export function BarList({ items, currency }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="rv-bars">
      {items.map((i) => (
        <div className="rv-bar" key={i.label}>
          <div className="rv-bar-l">{i.label}</div>
          <div className="rv-bar-t">
            <i style={{ width: `${(i.value / max) * 100}%`, background: i.color || '#0F5C5C' }} />
          </div>
          <div className="rv-bar-v">{i.text ?? fmt(i.value, currency)}</div>
        </div>
      ))}
    </div>
  );
}

/** Colunas por mês (entrada x saída e, se houver, uma terceira: c). months: [{ label, a, b, c? }]. */
export function PairChart({
  months,
  aLabel = 'Entradas',
  bLabel = 'Saídas',
  cLabel,
  aColor = '#0F5C5C',
  bColor = '#A6432C',
  cColor = '#C0912F',
}) {
  const hasC = !!cLabel;
  const max = Math.max(1, ...months.flatMap((m) => [m.a, m.b, hasC ? m.c || 0 : 0]));
  return (
    <div className="rv-chart">
      <div className="rv-legend">
        <span>
          <i style={{ background: aColor }} />
          {aLabel}
        </span>
        <span>
          <i style={{ background: bColor }} />
          {bLabel}
        </span>
        {hasC && (
          <span>
            <i style={{ background: cColor }} />
            {cLabel}
          </span>
        )}
      </div>
      <div className="rv-cols">
        {months.map((m) => (
          <div className="rv-col" key={m.label}>
            <div className="rv-col-bars">
              <i style={{ height: `${(m.a / max) * 100}%`, background: aColor }} title={fmt(m.a)} />
              <i style={{ height: `${(m.b / max) * 100}%`, background: bColor }} title={fmt(m.b)} />
              {hasC && (
                <i
                  style={{ height: `${(Math.max(m.c || 0, 0) / max) * 100}%`, background: cColor }}
                  title={fmt(m.c || 0)}
                />
              )}
            </div>
            <div className="rv-col-l">{m.label}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Coluna única por mês (ex.: proventos). */
export function SingleChart({ months, color = '#C0912F' }) {
  const max = Math.max(1, ...months.map((m) => m.value));
  return (
    <div className="rv-chart">
      <div className="rv-cols">
        {months.map((m) => (
          <div className="rv-col" key={m.label}>
            <div className="rv-col-bars">
              <i style={{ height: `${(m.value / max) * 100}%`, background: color }} title={fmt(m.value)} />
            </div>
            <div className="rv-col-l">{m.label}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Note({ children, tone }) {
  return <p className={`rv-note${tone ? ` ${tone}` : ''}`}>{children}</p>;
}

export const signClass = (v) => (v < 0 ? 'neg' : v > 0 ? 'pos' : '');
