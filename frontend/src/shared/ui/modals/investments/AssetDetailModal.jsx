// Modal com o detalhe de um ativo: valor, lucro, custo, dividendos, gráfico "quanto vale x quanto pagou" e as operações.
// Usado por: pages/investments/portfolio/Portfolio.jsx

import { dividendsApi, investmentsApi } from '../../../../api/resources';
import { useFetch } from '../../../hooks/useFetch';
import { fmt, fmtDateShort, monthLabel } from '../../../utils/format';
import { fixedIncomeRateLabel, isValueBasedFixedIncome } from '../../../utils/fixedIncome';
import { assetTypeLabel } from '../../../utils/investments/assetTypes';
import { IconPencil } from '../../../components/icons/index';
import InvestmentEvolutionChart from './InvestmentEvolutionChart';
import ModalBase from '../ModalBase';
import Skeleton from '../../../components/feedback/Skeleton';

function signed(value, currency) {
  return `${value >= 0 ? '+' : '−'}${fmt(Math.abs(value), currency)}`;
}

function tradeTitle(tx, valueBased) {
  if (!valueBased) return tx.type === 'buy' ? 'Compra' : 'Venda';
  if (tx.type === 'buy') return 'Aporte';
  return tx.realized?.full ? 'Resgate total' : 'Resgate';
}

function tradeMeta(tx, asset, valueBased, currency) {
  if (valueBased) {
    if (tx.type === 'buy') return tx.fixed_income_rate_pct != null ? fixedIncomeRateLabel(asset, tx.fixed_income_rate_pct) : 'aplicação';
    return tx.fee_amount > 0 ? `imposto ${fmt(tx.fee_amount, currency)}` : 'resgate';
  }
  return `${tx.quantity.toLocaleString('pt-BR')} × ${fmt(tx.unit_price, currency)}`;
}

/**
 * Detalhe de um ativo da carteira. `asset` vem da lista de ativos (com
 * `position` e `currency`); `bankName` so' completa o subtitulo. Os botoes do
 * rodape devolvem a acao para a tela (editar, comprar mais, vender).
 */
export default function AssetDetailModal({ open, onClose, asset, bankName, onEdit, onTrade }) {
  const assetId = asset?.id || null;
  const currency = asset?.currency;

  const { data: evoData, initialLoading: evoLoading } = useFetch(
    (signal) => (assetId ? investmentsApi.assetEvolution(assetId, signal) : Promise.resolve({ evolution: [] })),
    [assetId, open]
  );
  const { data: txData, initialLoading: txLoading } = useFetch(
    (signal) =>
      assetId
        ? investmentsApi.listAssetTransactions({ asset_id: assetId, page_size: 50 }, signal)
        : Promise.resolve({ asset_transactions: [] }),
    [assetId, open]
  );
  const { data: schedulesData } = useFetch(() => dividendsApi.listSchedules(), [], { cacheKey: 'dividends.schedules' });

  if (!open || !asset) return null;

  const evolution = evoData?.evolution || [];
  const transactions = txData?.asset_transactions || [];
  const valueBased = isValueBasedFixedIncome(asset);
  const position = asset.position || {};
  // Vendido: o resumo da vida inteira do ativo, em vez da posicao zerada.
  const closed = position.quantity > 0 ? null : position.closed;
  const current = position.current_amount != null ? position.current_amount : position.invested_amount;
  const dividends = closed ? closed.dividends_total : position.dividends_total || 0;
  const profit = closed ? closed.profit : current + dividends - position.invested_amount;
  const pct = closed ? closed.return_pct : position.total_return_pct;
  // Sem cotacao automatica nem calculo pela taxa: o valor de hoje e' o que o usuario informa.
  const manualPrice = !asset.price_auto_updated && !valueBased;

  const nextSchedule = (schedulesData?.dividend_schedules || [])
    .filter((s) => s.active && s.asset_id === asset.id)
    .sort((a, b) => a.next_due_date.localeCompare(b.next_due_date))[0];
  const paysDividends = ['acoes', 'fii', 'fundos', 'etf'].includes(asset.type);
  const dividendNote = nextSchedule
    ? `próximo: ${fmtDateShort(nextSchedule.next_due_date)}${nextSchedule.expected_amount ? ` · ${fmt(nextSchedule.expected_amount, currency)}` : ''}`
    : paysDividends
      ? 'nenhum previsto'
      : 'não paga proventos';

  const subtitle = [asset.code ? asset.name : null, assetTypeLabel(asset.type), bankName]
    .filter(Boolean)
    .join(' · ');

  const stats = [
    closed ? {
      label: 'Vendido por',
      value: fmt(closed.sold_amount, currency),
      note: closed.avg_sell_price != null
        ? `preço médio ${fmt(closed.avg_sell_price, currency)} · ${fmtDateShort(closed.last_sale_date)}`
        : `resgatado em ${fmtDateShort(closed.last_sale_date)}`,
    } : {
      label: 'Valor hoje',
      value: fmt(current, currency),
      note: valueBased
        ? 'calculado pela taxa, todo dia'
        : manualPrice
          ? 'você informa o valor (marcação a mercado)'
          : asset.current_unit_price != null
            ? `${position.quantity.toLocaleString('pt-BR')} × ${fmt(asset.current_unit_price, currency)}`
            : `${position.quantity.toLocaleString('pt-BR')} un.`,
    },
    {
      label: 'Lucro',
      value: signed(profit, currency),
      tone: profit >= 0 ? 'up' : 'down',
      note: pct != null ? `${pct >= 0 ? '+' : '−'}${Math.abs(pct).toFixed(1).replace('.', ',')}% · já conta os dividendos` : 'já conta os dividendos',
    },
    {
      label: 'Você pagou',
      value: fmt(closed ? closed.bought_amount : position.invested_amount, currency),
      note: valueBased
        ? fixedIncomeRateLabel(asset, asset.fixed_income_avg_rate_pct ?? asset.fixed_income_rate_pct)
        : `preço médio ${fmt(closed ? closed.avg_buy_price : position.avg_unit_price, currency)}`,
    },
    { label: 'Dividendos recebidos', value: fmt(dividends, currency), tone: 'gold', note: dividendNote },
  ];

  return (
    <ModalBase
      open={open}
      onClose={onClose}
      title={asset.code || asset.name}
      size="md"
      scroll
      footer={
        <>
          <button type="button" className="btn btn-ghost iv-detail-edit" onClick={() => onEdit(asset)}>
            <IconPencil />
            Editar ativo
          </button>
          <span style={{ flex: 1 }} />
          {position.quantity > 0 && (
            <button type="button" className="btn btn-ghost" onClick={() => onTrade('sell', asset)}>
              {valueBased ? 'Resgatar' : 'Vender'}
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={() => onTrade('buy', asset)}>
            {valueBased ? 'Aplicar mais' : 'Comprar mais'}
          </button>
        </>
      }
    >
      <p className="iv-detail-sub">{subtitle}</p>

      <div className="iv-detail-stats">
        {stats.map((s) => (
          <div key={s.label}>
            <div className="iv-detail-label">{s.label}</div>
            <div className={`iv-detail-value num ${s.tone || ''}`}>{s.value}</div>
            <div className="iv-detail-note">{s.note}</div>
          </div>
        ))}
      </div>

      <h3 className="iv-detail-title">Quanto vale x quanto você pagou</h3>
      {evoLoading && <Skeleton width="100%" height={180} radius={8} />}
      {!evoLoading && evolution.length < 2 && <p className="iv-detail-empty">Histórico insuficiente para o gráfico.</p>}
      {!evoLoading && evolution.length >= 2 && <InvestmentEvolutionChart periods={evolution} />}

      <h3 className="iv-detail-title">{valueBased ? 'Aplicações e resgates' : 'Compras e vendas'}</h3>
      {txLoading && <Skeleton width="100%" height={90} radius={8} />}
      {!txLoading && transactions.length === 0 && <p className="iv-detail-empty">Nenhuma operação registrada.</p>}
      {!txLoading &&
        transactions.map((tx, i) => {
          const [, m, d] = tx.date.split('-');
          const profitOfSale = tx.type === 'sell' ? tx.realized?.gross_profit : null;
          return (
            <div className="iv-op" key={tx.id || `inherited-${i}`}>
              <span className="iv-date">
                <b>{d}</b>
                <small>{monthLabel(Number(m))}</small>
              </span>
              <span className="iv-op-main">
                <span className="iv-op-title">
                  {tradeTitle(tx, valueBased)}
                  {tx.inherited_from && <span className="iv-tag">via fusão com {tx.inherited_from}</span>}
                </span>
                <span className="iv-op-meta">
                  {tradeMeta(tx, asset, valueBased, currency)} · {tx.date.slice(0, 4)}
                </span>
              </span>
              <span className="iv-op-val num">
                {fmt(tx.total_amount, currency)}
                {profitOfSale != null && (
                  <small className={profitOfSale >= 0 ? 'up' : 'down'}>lucro {signed(profitOfSale, currency)}</small>
                )}
              </span>
            </div>
          );
        })}
    </ModalBase>
  );
}
