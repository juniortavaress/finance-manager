// Histórico de Movimentações: compras e vendas agrupadas por mês, com editar/excluir e "ver mais".
// Usado por: pages/investments/movements/Movements.jsx

import { useState } from 'react';
import { fmt, monthLabel, monthLabelFull } from '../../../../shared/utils/format';
import { fixedIncomeRateLabel } from '../../../../shared/utils/fixedIncome';
import { IconPencil, IconSwap, IconTrash } from '../../../../shared/components/icons/index';
import Skeleton from '../../../../shared/components/feedback/Skeleton';
import EmptyState from '../../../../shared/components/feedback/EmptyState';

const PAGE = 50;

function signed(value, currency) {
  return `${value >= 0 ? '+' : '−'}${fmt(Math.abs(value), currency)}`;
}

function kindLabel(item) {
  if (item.valueBased) return item.type === 'buy' ? 'aporte' : 'resgate';
  return item.type === 'buy' ? 'compra' : 'venda';
}

// Linha de detalhe: quantidade x preco, ou - na renda fixa lancada por valor - a taxa / o imposto.
function detail(item) {
  const { tx, currency } = item;
  if (!item.valueBased) return `${tx.quantity.toLocaleString('pt-BR')} × ${fmt(tx.unit_price, currency)}`;
  if (tx.type === 'buy') return tx.fixed_income_rate_pct != null ? fixedIncomeRateLabel(tx.asset, tx.fixed_income_rate_pct) : 'aplicação';
  return tx.fee_amount > 0 ? `imposto ${fmt(tx.fee_amount, currency)}` : 'resgate';
}

/**
 * `items`: operacoes ja filtradas e ordenadas (mais recentes primeiro), cada uma
 * { tx, currency, bankName, bankColor, valueBased }.
 */
export default function MovementsHistory({ items, loading, onEdit, onDelete }) {
  const [expanded, setExpanded] = useState(false);

  if (loading) {
    return (
      <div className="iv-history">
        {[0, 1, 2, 3].map((i) => (
          <div className="iv-op" key={i}>
            <Skeleton width={30} height={30} />
            <span className="iv-op-main">
              <Skeleton width={140} height={13} style={{ marginBottom: 5 }} />
              <Skeleton width={200} height={11} />
            </span>
            <Skeleton width={80} height={14} />
          </div>
        ))}
      </div>
    );
  }
  if (items.length === 0) {
    return (
      <div className="empty-card">
        <EmptyState icon={IconSwap} title="Nenhuma movimentação encontrada" subtitle="Troque o período, o tipo ou a busca." />
      </div>
    );
  }

  const visible = expanded ? items : items.slice(0, PAGE);
  const groups = [];
  visible.forEach((item) => {
    const key = item.tx.date.slice(0, 7);
    if (groups[groups.length - 1]?.key !== key) groups.push({ key, items: [] });
    groups[groups.length - 1].items.push(item);
  });

  return (
    <div className="iv-history">
      {groups.map((g) => (
        <div key={g.key} className="iv-month">
          <div className="iv-month-title num">
            {monthLabelFull(Number(g.key.slice(5)))} {g.key.slice(0, 4)}
          </div>
          {g.items.map((item) => {
            const { tx, currency } = item;
            const sale = tx.type === 'sell';
            const realized = sale ? tx.realized?.net_profit : null;
            return (
              <div className="iv-op iv-op-row" key={tx.id}>
                <span className="iv-date">
                  <b>{tx.date.slice(8, 10)}</b>
                  <small>{monthLabel(Number(tx.date.slice(5, 7)))}</small>
                </span>
                <span className="iv-bank-bar" style={{ background: item.bankColor }} aria-hidden="true" />
                <span className="iv-op-main">
                  <span className="iv-op-title">
                    <span className="iv-op-name">{tx.asset.code || tx.asset.name}</span>
                    <span className={`iv-tag ${sale ? 'sell' : 'buy'}`}>{kindLabel(item)}</span>
                  </span>
                  <span className="iv-op-meta">
                    {detail(item)} · {item.bankName}
                  </span>
                </span>
                <span className="iv-op-actions">
                  <button type="button" className="iv-ghost" aria-label="Editar" onClick={() => onEdit(tx)}>
                    <IconPencil />
                  </button>
                  <button type="button" className="iv-ghost danger" aria-label="Excluir" onClick={() => onDelete(tx)}>
                    <IconTrash />
                  </button>
                </span>
                <span className="iv-op-val num">
                  {fmt(tx.total_amount, currency)}
                  {realized != null && <small className={realized >= 0 ? 'up' : 'down'}>lucro {signed(realized, currency)}</small>}
                </span>
              </div>
            );
          })}
        </div>
      ))}
      {items.length > PAGE && (
        <button type="button" className="iv-more" onClick={() => setExpanded((v) => !v)}>
          {expanded ? 'Mostrar menos' : `Ver mais ${items.length - PAGE}`}
        </button>
      )}
    </div>
  );
}

