// Tabela de ativos da Carteira (ordenável pelas colunas) e, no celular, a mesma lista em linhas.
// Usado por: pages/investments/portfolio/Portfolio.jsx

import { fmt } from '../../../../shared/utils/format';
import { assetTypeColor } from '../../../../shared/utils/investments/assetTypes';
import CurrencyInput from '../../../../shared/components/forms/CurrencyInput';
import Skeleton from '../../../../shared/components/feedback/Skeleton';

const ASSET_COLUMNS = [
  { key: 'name', label: 'Ativo', align: 'start' },
  { key: 'avg', label: 'Preço médio' },
  { key: 'invested', label: 'Investido' },
  { key: 'current', label: 'Atual' },
  { key: 'dividends', label: 'Dividendos' },
  { key: 'profit', label: 'Lucro' },
  { key: 'pct', label: 'Rent.' },
];

// Ativos vendidos: o que se pagou e recebeu na vida inteira do ativo.
const ARCHIVED_COLUMNS = [
  { key: 'name', label: 'Ativo', align: 'start' },
  { key: 'avg', label: 'Preço de compra' },
  { key: 'sell', label: 'Preço de venda' },
  { key: 'invested', label: 'Investido' },
  { key: 'current', label: 'Vendido' },
  { key: 'profit', label: 'Lucro' },
  { key: 'pct', label: 'Rent.' },
];

// Na tabela, reais sem o "R$" (todas as colunas sao valores); outra moeda mantem o simbolo.
function cell(value, currency) {
  const text = fmt(value, currency);
  return currency === 'BRL' ? text.replace('R$ ', '') : text;
}

function signedCell(value, currency) {
  const text = cell(Math.abs(value), currency);
  return `${value >= 0 ? '+' : '−'}${text}`;
}

function pctText(pct) {
  return pct == null ? '—' : `${pct >= 0 ? '+' : '−'}${Math.abs(pct).toFixed(1).replace('.', ',')}%`;
}

function trend(value) {
  if (value == null || value === 0) return '';
  return value > 0 ? 'up' : 'down';
}

/**
 * `rows`: ativos ja prontos para exibir (ver Portfolio.jsx). Ativos de valor
 * manual (ex.: IPCA+) mostram o "Atual" sublinhado; clicar nele edita ali mesmo.
 */
export default function AssetsTable({ rows, loading, sort, onSort, onOpen, priceEdit, archived = false }) {
  const columns = archived ? ARCHIVED_COLUMNS : ASSET_COLUMNS;

  function currentCell(row) {
    if (priceEdit.editingId === row.id) {
      return (
        <div className="num" onClick={(e) => e.stopPropagation()}>
          <CurrencyInput
            autoFocus
            value={priceEdit.value}
            onChange={priceEdit.onChange}
            onKeyDown={(e) => {
              e.stopPropagation(); // senao o Enter tambem abre o detalhe do ativo
              if (e.key === 'Enter') priceEdit.onSave(row);
              if (e.key === 'Escape') priceEdit.onCancel();
            }}
            onBlur={() => priceEdit.onSave(row)}
            disabled={priceEdit.saving}
            style={{ width: '100%', padding: '4px 6px', fontSize: 12.5 }}
          />
        </div>
      );
    }
    if (row.manualPrice) {
      return (
        <span
          className="num iv-manual"
          role="button"
          tabIndex={0}
          title="Valor informado por você. Clique para atualizar com o valor da corretora."
          onClick={(e) => {
            e.stopPropagation();
            priceEdit.onStart(row);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.stopPropagation();
              priceEdit.onStart(row);
            }
          }}
        >
          {cell(row.current, row.currency)}
        </span>
      );
    }
    return (
      <span className="num iv-strong" title={row.autoPriceTip}>
        {cell(row.current, row.currency)}
      </span>
    );
  }

  if (loading) {
    return (
      <div className="iv-table">
        {[0, 1, 2, 3, 4].map((i) => (
          <div className="iv-tr" key={i}>
            <div>
              <Skeleton width={90} height={13} style={{ marginBottom: 5 }} />
              <Skeleton width={150} height={11} />
            </div>
            {[0, 1, 2, 3, 4, 5].map((j) => (
              <Skeleton key={j} width={64} height={13} style={{ marginLeft: 'auto' }} />
            ))}
          </div>
        ))}
      </div>
    );
  }

  return (
    <>
      <div className="iv-table iv-desktop" role="table">
        <div className="iv-tr iv-th" role="row">
          {columns.map((c) => (
            <button
              type="button"
              key={c.key}
              role="columnheader"
              className={`iv-thc${sort.key === c.key ? ' sorted' : ''}${c.align === 'start' ? ' start' : ''}`}
              aria-sort={sort.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
              onClick={() => onSort(c.key)}
            >
              {c.label}
              <span className="iv-arrow">{sort.key === c.key ? (sort.dir === 'asc' ? '▲' : '▼') : ''}</span>
            </button>
          ))}
        </div>
        {rows.map((row) => (
          <div
            className="iv-tr iv-row"
            role="row"
            tabIndex={0}
            key={row.id}
            onClick={() => onOpen(row.asset)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onOpen(row.asset);
            }}
          >
            <div className="iv-asset">
              <div className="iv-asset-name">
                {row.code}
                {row.name && <span>{row.name}</span>}
              </div>
              <div className="iv-asset-sub">
                <i style={{ background: row.bankColor }} />
                {row.sub}
              </div>
            </div>
            <span className={`num${row.avgPrice == null ? ' faint' : ''}`}>
              {row.avgPrice == null ? '—' : cell(row.avgPrice, row.currency)}
            </span>
            {archived ? (
              <>
                <span className={`num${row.sellPrice == null ? ' faint' : ''}`}>
                  {row.sellPrice == null ? '—' : cell(row.sellPrice, row.currency)}
                </span>
                <span className="num">{cell(row.invested, row.currency)}</span>
                <span className="num iv-strong">{cell(row.current, row.currency)}</span>
                <span className="num" title={row.dividends ? `Inclui ${fmt(row.dividends, row.currency)} de dividendos` : undefined}>
                  {signedCell(row.profit, row.currency)}
                </span>
              </>
            ) : (
              <>
                <span className="num">{cell(row.invested, row.currency)}</span>
                {currentCell(row)}
                <span className={`num${row.dividends ? '' : ' faint'}`}>{row.dividends ? cell(row.dividends, row.currency) : '—'}</span>
                <span className="num">{signedCell(row.profit, row.currency)}</span>
              </>
            )}
            <span className={`num iv-pct ${trend(row.pct)}`}>{pctText(row.pct)}</span>
          </div>
        ))}
      </div>

      <div className="iv-mobile">
        {rows.map((row) => (
          <button type="button" className="iv-mrow" key={row.id} onClick={() => onOpen(row.asset)}>
            <span className="iv-tile" style={{ background: `${assetTypeColor(row.type)}1f`, color: assetTypeColor(row.type) }}>
              {row.code.replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase()}
            </span>
            <span className="iv-mrow-main">
              <span className="iv-asset-name">{row.code}</span>
              <span className="iv-asset-sub">{row.sub}</span>
            </span>
            <span className="iv-mrow-val">
              <span className="num">{archived ? signedCell(row.profit, row.currency) : fmt(row.current, row.currency)}</span>
              <span className={`num iv-pct ${trend(row.pct)}`}>{pctText(row.pct)}</span>
            </span>
          </button>
        ))}
      </div>
    </>
  );
}
