// Página Carteira (/investimentos/carteira): tabela de ativos, filtros e detalhe do ativo.
// Usado por: app/App.jsx

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { investmentsApi } from '../../../api/resources';
import { useFetch } from '../../../shared/hooks/useFetch';
import { useBanks } from '../../../shared/hooks/resources/useBanks';
import { useAccounts } from '../../../shared/hooks/resources/useAccounts';
import { investmentAccounts as filterInvestment } from '../../../shared/utils/accounts';
import { useToast } from '../../../shared/ui/toast/ToastContext';
import { fmt, fmtDateFull } from '../../../shared/utils/format';
import { maskToNumber, numberToMasked } from '../../../shared/utils/currency';
import { isValueBasedFixedIncome } from '../../../shared/utils/fixedIncome';
import { IconSearch, IconPencil, IconInfo } from '../../../shared/components/icons/index';
import CurrencyInput from '../../../shared/components/forms/CurrencyInput';
import Skeleton from '../../../shared/components/feedback/Skeleton';
import NewAssetModal from '../../../shared/ui/modals/investments/NewAssetModal';
import AssetDetailModal from '../../../shared/ui/modals/investments/AssetDetailModal';
import Dropdown from '../../../shared/ui/dropdown/Dropdown';

const TYPE_LABELS = {
  renda_fixa: 'Renda fixa',
  acoes: 'Ações',
  fii: 'FII',
  fundos: 'Fundos',
  etf: 'ETF',
  cripto: 'Cripto',
  outro: 'Outro',
};
const TYPE_COLORS = {
  renda_fixa: '#0F5C5C',
  acoes: '#C0912F',
  fii: '#3D7A8C',
  fundos: '#7A4FE0',
  etf: '#2E7D5B',
  cripto: '#A6432C',
  outro: '#8B9A97',
};

const FIXED_INCOME_TYPE_LABELS = {
  pos_fixado: 'Pós-fixado',
  pre_fixado: 'Pré-fixado',
  ipca: 'IPCA+',
};

// Indexadores pos-fixados com calculo automatico no backend (CDI/Selic via
// API do Banco Central) - ver economic_index_service.py.
const AUTO_POS_FIXADO_INDEXERS = ['CDI', 'SELIC'];

function autoPriceTooltip(asset, isAutoFixed) {
  if (isAutoFixed) return 'Calculado automaticamente pela taxa de renda fixa';
  if (asset.type === 'acoes' || asset.type === 'fii') return 'Atualizado automaticamente pela cotação do Yahoo Finance';
  return 'Atualizado automaticamente pela cotação da Binance';
}

function isAutoFixedIncome(asset) {
  if (asset.type !== 'renda_fixa') return false;
  if (asset.fixed_income_type === 'pre_fixado') return true;
  if (asset.fixed_income_type === 'pos_fixado') {
    return AUTO_POS_FIXADO_INDEXERS.includes((asset.fixed_income_indexer || '').toUpperCase());
  }
  return false;
}

const IPCA_INFO_TEXT =
  'Títulos indexados ao IPCA (Tesouro IPCA+, CDBs IPCA+ etc.) oscilam por marcação a mercado — o preço de negociação muda com a taxa de juros de longo prazo, podendo ficar abaixo do valor investido mesmo com IPCA positivo. Não é possível calcular esse valor automaticamente; insira manualmente o valor atual mostrado na sua corretora.';

function IpcaInfoIcon() {
  return (
    <span title={IPCA_INFO_TEXT} style={{ display: 'inline-flex', color: 'var(--ink-faint)', cursor: 'help', flexShrink: 0 }}>
      <IconInfo style={{ width: 13, height: 13 }} />
    </span>
  );
}

function fixedIncomeSubLabel(asset) {
  const parts = [];
  if (asset.fixed_income_type) parts.push(FIXED_INCOME_TYPE_LABELS[asset.fixed_income_type] || asset.fixed_income_type);
  if (asset.fixed_income_rate_pct != null) {
    const indexer = asset.fixed_income_indexer ? ` ${asset.fixed_income_indexer}` : '';
    parts.push(`${asset.fixed_income_rate_pct}%${indexer}`);
  }
  if (asset.maturity_date) parts.push(fmtDateFull(asset.maturity_date));
  return parts.join(' · ') || asset.name;
}

const COLUMNS = [
  { key: 'name', label: 'Ativo' },
  { key: 'type', label: 'Tipo' },
  { key: 'bank', label: 'Corretora' },
  { key: 'quantity', label: 'Qtd.' },
  { key: 'invested_amount', label: 'Investido' },
  { key: 'current_amount', label: 'Atual' },
  { key: 'dividends_total', label: 'Dividendos' },
  { key: 'profit_amount', label: 'Lucro' },
  { key: 'rent', label: 'Rent.' },
];

function profitAmount(a) {
  const current = a.position.current_amount != null ? a.position.current_amount : a.position.invested_amount;
  return current + (a.position.dividends_total || 0) - a.position.invested_amount;
}

export default function Portfolio() {
  const [showArchived, setShowArchived] = useState(false);
  const { data: assetsData, setData: setAssetsData, loading: assetsLoading, reload: reloadAssets } = useFetch((signal) => investmentsApi.listAssets(false, signal), [], {
    cacheKey: 'investments.assets',
  });
  const { banks, reload: reloadBanks } = useBanks();
  const { accounts, reload: reloadAccounts } = useAccounts();
  const bankById = useCallback((id) => banks.find((b) => b.id === id), [banks]);
  const investmentAccounts = useMemo(() => filterInvestment(accounts), [accounts]);
  const { showSuccess, showError } = useToast();

  const [search, setSearch] = useState('');
  const [bankFilter, setBankFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [sort, setSort] = useState({ key: 'current_amount', dir: 'desc' });

  const [editingAsset, setEditingAsset] = useState(null);
  const [detailAsset, setDetailAsset] = useState(null);
  const [editingPriceId, setEditingPriceId] = useState(null);
  const [editingPriceValue, setEditingPriceValue] = useState('');
  const [savingPrice, setSavingPrice] = useState(false);
  const editSettledRef = useRef(false);

  const assets = showArchived ? assetsData?.archived_assets || [] : assetsData?.assets || [];
  const hasArchived = (assetsData?.archived_assets || []).length > 0;

  useEffect(() => {
    setSearch('');
    setBankFilter('');
    setTypeFilter('');
  }, [showArchived]);

  useEffect(() => {
    if (!hasArchived && showArchived) setShowArchived(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasArchived]);

  function reload() {
    reloadAssets();
    reloadBanks();
    reloadAccounts();
  }

  function accountFor(asset) {
    return investmentAccounts.find((a) => a.investment_account?.id === asset.investment_account_id) || null;
  }

  function bankFor(asset) {
    const account = accountFor(asset);
    return account ? bankById(account.bank_id) : null;
  }

  const enriched = useMemo(() => {
    return assets.map((a) => {
      const bank = bankFor(a);
      const account = accountFor(a);
      return {
        ...a,
        bankName: bank?.name || '',
        bankColor: bank?.color_hex || '#8B9A97',
        currency: account?.currency || 'BRL',
        rent: a.position.total_return_pct,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assets, investmentAccounts, banks]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return enriched.filter((a) => {
      if (term && !(a.code || '').toLowerCase().includes(term) && !a.name.toLowerCase().includes(term)) return false;
      if (bankFilter && a.bankName !== bankFilter) return false;
      if (typeFilter && a.type !== typeFilter) return false;
      return true;
    });
  }, [enriched, search, bankFilter, typeFilter]);

  const sorted = useMemo(() => {
    const sortValue = {
      name: (a) => (a.code || a.name).toLowerCase(),
      type: (a) => a.type,
      bank: (a) => a.bankName.toLowerCase(),
      quantity: (a) => a.position.quantity,
      invested_amount: (a) => a.position.invested_amount,
      current_amount: (a) => a.position.current_amount ?? a.position.invested_amount,
      dividends_total: (a) => a.position.dividends_total,
      profit_amount: (a) => profitAmount(a),
      rent: (a) => (a.rent != null ? a.rent : -Infinity),
    }[sort.key];

    return [...filtered].sort((x, y) => {
      const vx = sortValue(x);
      const vy = sortValue(y);
      if (vx < vy) return sort.dir === 'asc' ? -1 : 1;
      if (vx > vy) return sort.dir === 'asc' ? 1 : -1;
      return 0;
    });
  }, [filtered, sort]);

  function toggleSort(key) {
    setSort((prev) => (prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'desc' }));
  }

  const bankOptions = useMemo(() => [...new Set(enriched.map((a) => a.bankName).filter(Boolean))], [enriched]);
  const typeOptions = useMemo(() => [...new Set(enriched.map((a) => a.type))], [enriched]);

  function startEditTotal(asset) {
    const currentAmount = asset.position.current_amount != null ? asset.position.current_amount : asset.position.invested_amount;
    editSettledRef.current = false;
    setEditingPriceId(asset.id);
    setEditingPriceValue(currentAmount != null ? numberToMasked(currentAmount) : '');
  }

  function cancelEditPrice() {
    editSettledRef.current = true;
    setEditingPriceId(null);
    setEditingPriceValue('');
  }

  // Aplica o novo valor atual direto na lista em memória (mesma conta do
  // backend em _asset_position para ativos de preço manual), sem refazer o
  // GET /assets - evita o skeleton piscando depois de editar um valor.
  function applyCurrentPriceLocally(assetId, unitPrice) {
    const patch = (a) => {
      if (a.id !== assetId) return a;
      const { quantity, invested_amount: invested, dividends_total: dividends } = a.position;
      const currentAmount = unitPrice != null ? quantity * unitPrice : null;
      const base = currentAmount != null ? currentAmount : invested;
      return {
        ...a,
        current_unit_price: unitPrice,
        position: {
          ...a.position,
          current_amount: currentAmount,
          total_return_pct: invested > 0 ? ((base + (dividends || 0)) / invested - 1) * 100 : null,
        },
      };
    };
    setAssetsData((prev) =>
      prev ? { ...prev, assets: prev.assets?.map(patch), archived_assets: prev.archived_assets?.map(patch) } : prev
    );
  }

  async function saveEditTotal(asset) {
    if (editSettledRef.current) return;
    editSettledRef.current = true;
    const total = maskToNumber(editingPriceValue);
    const quantity = asset.position.quantity || 0;
    const unitPrice = quantity > 0 && total > 0 ? total / quantity : null;
    setSavingPrice(true);
    try {
      await investmentsApi.updateAsset(asset.id, { current_unit_price: unitPrice });
      applyCurrentPriceLocally(asset.id, unitPrice);
      showSuccess('Valor atualizado com sucesso.');
      setEditingPriceId(null);
      setEditingPriceValue('');
    } catch (err) {
      showError(err.message || 'Não foi possível atualizar o valor.');
    } finally {
      setSavingPrice(false);
    }
  }

  return (
    <div className="screen active">
      <div className="topbar">
        <div>
          <h1>Carteira</h1>
          <p className="page-sub">Seus ativos sempre à vista.</p>
        </div>
        {hasArchived && (
          <div className="seg" style={{ maxWidth: 280 }}>
            <div className={`seg-opt${!showArchived ? ' active' : ''}`} onClick={() => setShowArchived(false)}>
              Ativos
            </div>
            <div className={`seg-opt${showArchived ? ' active' : ''}`} onClick={() => setShowArchived(true)}>
              Arquivados
            </div>
          </div>
        )}
      </div>

      <div className="card" style={{ marginBottom: 16, padding: 6 }}>
        <div className="filter-bar">
          <div className="filter-search">
            <IconSearch />
            <input
              type="text"
              placeholder="Buscar ativo ou ticker..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="filter-select">
            <Dropdown value={bankFilter} onChange={(e) => setBankFilter(e.target.value)}>
              <option value="">Todas as corretoras</option>
              {bankOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </Dropdown>
          </div>
          <div className="filter-select">
            <Dropdown value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
              <option value="">Todos os tipos</option>
              {typeOptions.map((type) => (
                <option key={type} value={type}>
                  {TYPE_LABELS[type] || type}
                </option>
              ))}
            </Dropdown>
          </div>
        </div>
      </div>

      <div className="card asset-list-card">
        <div className="asset-table-wrap">
          <div className="asset-row asset-head">
            {COLUMNS.map((c) => (
              <div
                key={c.key}
                className={`a-sortable${sort.key === c.key ? ' sorted' : ''}`}
                onClick={() => toggleSort(c.key)}
              >
                {c.label}
                <span className="arrow">{sort.key === c.key && sort.dir === 'asc' ? '▴' : '▾'}</span>
              </div>
            ))}
          </div>

          {assetsLoading &&
            [0, 1, 2, 3, 4].map((i) => (
              <div className="asset-row" key={i}>
                <div>
                  <Skeleton width={80} height={13} style={{ marginBottom: 5 }} />
                  <Skeleton width={120} height={11} />
                </div>
                <Skeleton width={60} height={18} radius={20} />
                <Skeleton width={90} height={13} />
                <Skeleton width={40} height={13} />
                <Skeleton width={70} height={13} />
                <Skeleton width={70} height={13} />
                <Skeleton width={70} height={13} />
                <Skeleton width={70} height={13} />
                <Skeleton width={50} height={13} />
              </div>
            ))}

          {!assetsLoading && sorted.length === 0 && (
            <div style={{ padding: '20px 4px', fontSize: 12.5, color: 'var(--ink-faint)' }}>
              {showArchived ? 'Nenhum ativo arquivado.' : 'Nenhum ativo encontrado com esses filtros.'}
            </div>
          )}

          {!assetsLoading && sorted.map((a) => {
            const color = TYPE_COLORS[a.type] || '#8B9A97';
            const currentAmount = a.position.current_amount != null ? a.position.current_amount : a.position.invested_amount;
            const isAutoFixed = isAutoFixedIncome(a);
            const isAutoPrice = isAutoFixed || a.price_auto_updated;
            const profit = profitAmount(a);
            return (
              <div className="asset-row clickable" key={a.id} onClick={() => setDetailAsset(a)}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                    <div className="a-name">{a.code || a.name}</div>
                    <button
                      type="button"
                      title="Editar ativo"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingAsset(a);
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: 20,
                        height: 20,
                        borderRadius: 6,
                        border: 'none',
                        background: 'transparent',
                        color: 'var(--ink-faint)',
                        cursor: 'pointer',
                        flexShrink: 0,
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.color = 'var(--teal)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.color = 'var(--ink-faint)';
                      }}
                    >
                      <IconPencil style={{ width: 11, height: 11 }} />
                    </button>
                    {a.fixed_income_type === 'ipca' && <IpcaInfoIcon />}
                  </div>
                  <div className="a-sub">{a.type === 'renda_fixa' ? fixedIncomeSubLabel(a) : a.name}</div>
                </div>
                <div>
                  <span className="tipo-tag" style={{ background: `${color}22`, color }}>
                    <span className="dot" style={{ background: color }} />
                    {TYPE_LABELS[a.type] || a.type}
                  </span>
                </div>
                <div className="bank-chip-mini">
                  <span className="dot" style={{ background: a.bankColor }} />
                  {a.bankName}
                </div>
                <div className="a-num">{isValueBasedFixedIncome(a) ? '—' : a.position.quantity}</div>
                <div className="a-num">{fmt(a.position.invested_amount, a.currency)}</div>
                {isAutoPrice ? (
                  <div
                    className="a-num"
                    title={autoPriceTooltip(a, isAutoFixed)}
                  >
                    {currentAmount != null ? fmt(currentAmount, a.currency) : '—'}
                  </div>
                ) : editingPriceId === a.id ? (
                  <div onClick={(e) => e.stopPropagation()}>
                    <CurrencyInput
                      autoFocus
                      value={editingPriceValue}
                      onChange={setEditingPriceValue}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') saveEditTotal(a);
                        if (e.key === 'Escape') cancelEditPrice();
                      }}
                      onBlur={() => saveEditTotal(a)}
                      disabled={savingPrice}
                      style={{ width: '100%', padding: '4px 6px', fontSize: 12.5 }}
                    />
                  </div>
                ) : (
                  <div
                    className="a-num"
                    title="Clique para editar"
                    style={{ cursor: 'pointer', textDecoration: 'underline dotted', textUnderlineOffset: 3 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      startEditTotal(a);
                    }}
                  >
                    {fmt(currentAmount, a.currency)}
                  </div>
                )}
                <div className="a-num" style={{ color: a.position.dividends_total > 0 ? 'var(--gold)' : undefined }}>
                  {fmt(a.position.dividends_total, a.currency)}
                </div>
                <div className="a-num" style={{ color: profit >= 0 ? 'var(--teal)' : 'var(--brick)' }}>
                  {profit >= 0 ? '+' : ''}
                  {fmt(profit, a.currency)}
                </div>
                <div className={`a-rent ${a.rent == null ? '' : a.rent >= 0 ? 'up' : 'down'}`}>
                  {a.rent == null ? '—' : `${a.rent >= 0 ? '+' : ''}${a.rent.toFixed(1)}%`}
                </div>
              </div>
            );
          })}
        </div>

        <div className="asset-card-list">
          {assetsLoading &&
            [0, 1, 2].map((i) => (
              <div className="asset-card" key={i}>
                <div className="asset-card-head">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <Skeleton width={90} height={13} style={{ marginBottom: 5 }} />
                    <Skeleton width={130} height={11} />
                  </div>
                  <Skeleton width={60} height={18} radius={20} />
                </div>
                <Skeleton width={100} height={12} style={{ marginBottom: 10 }} />
                <div className="asset-card-grid">
                  {[0, 1, 2, 3].map((j) => (
                    <div key={j}>
                      <Skeleton width={50} height={10} style={{ marginBottom: 5 }} />
                      <Skeleton width={70} height={13} />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          {!assetsLoading && sorted.length === 0 && (
            <div style={{ padding: '20px 4px', fontSize: 12.5, color: 'var(--ink-faint)' }}>
              {showArchived ? 'Nenhum ativo arquivado.' : 'Nenhum ativo encontrado com esses filtros.'}
            </div>
          )}
          {!assetsLoading && sorted.map((a) => {
            const color = TYPE_COLORS[a.type] || '#8B9A97';
            const currentAmount = a.position.current_amount != null ? a.position.current_amount : a.position.invested_amount;
            const isAutoFixed = isAutoFixedIncome(a);
            const isAutoPrice = isAutoFixed || a.price_auto_updated;
            const profit = profitAmount(a);
            return (
              <div className="asset-card clickable" key={a.id} onClick={() => setDetailAsset(a)}>
                <div className="asset-card-head">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      <div className="a-name">{a.code || a.name}</div>
                      <button
                        type="button"
                        title="Editar ativo"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingAsset(a);
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          width: 22,
                          height: 22,
                          borderRadius: 6,
                          border: 'none',
                          background: 'transparent',
                          color: 'var(--ink-faint)',
                          cursor: 'pointer',
                          flexShrink: 0,
                        }}
                      >
                        <IconPencil style={{ width: 11, height: 11 }} />
                      </button>
                      {a.fixed_income_type === 'ipca' && <IpcaInfoIcon />}
                    </div>
                    <div className="a-sub">{a.type === 'renda_fixa' ? fixedIncomeSubLabel(a) : a.name}</div>
                  </div>
                  <span className="tipo-tag" style={{ background: `${color}22`, color, flexShrink: 0 }}>
                    <span className="dot" style={{ background: color }} />
                    {TYPE_LABELS[a.type] || a.type}
                  </span>
                </div>

                <div className="bank-chip-mini" style={{ marginBottom: 10 }}>
                  <span className="dot" style={{ background: a.bankColor }} />
                  {a.bankName}
                </div>

                <div className="asset-card-grid">
                  <div>
                    <div className="asset-card-label">Qtd.</div>
                    <div className="a-num">{isValueBasedFixedIncome(a) ? '—' : a.position.quantity}</div>
                  </div>
                  <div>
                    <div className="asset-card-label">Investido</div>
                    <div className="a-num">{fmt(a.position.invested_amount, a.currency)}</div>
                  </div>
                  <div>
                    <div className="asset-card-label">Atual</div>
                    {isAutoPrice ? (
                      <div
                        className="a-num"
                        title={autoPriceTooltip(a, isAutoFixed)}
                      >
                        {currentAmount != null ? fmt(currentAmount, a.currency) : '—'}
                      </div>
                    ) : editingPriceId === a.id ? (
                      <div onClick={(e) => e.stopPropagation()}>
                        <CurrencyInput
                          autoFocus
                          value={editingPriceValue}
                          onChange={setEditingPriceValue}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') saveEditTotal(a);
                            if (e.key === 'Escape') cancelEditPrice();
                          }}
                          onBlur={() => saveEditTotal(a)}
                          disabled={savingPrice}
                          style={{ width: '100%', padding: '4px 6px', fontSize: 12.5 }}
                        />
                      </div>
                    ) : (
                      <div
                        className="a-num"
                        title="Clique para editar"
                        style={{ cursor: 'pointer', textDecoration: 'underline dotted', textUnderlineOffset: 3 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          startEditTotal(a);
                        }}
                      >
                        {fmt(currentAmount, a.currency)}
                      </div>
                    )}
                  </div>
                  <div>
                    <div className="asset-card-label">Dividendos</div>
                    <div className="a-num" style={{ color: a.position.dividends_total > 0 ? 'var(--gold)' : undefined }}>
                      {fmt(a.position.dividends_total, a.currency)}
                    </div>
                  </div>
                  <div>
                    <div className="asset-card-label">Lucro</div>
                    <div className="a-num" style={{ color: profit >= 0 ? 'var(--teal)' : 'var(--brick)' }}>
                      {profit >= 0 ? '+' : ''}
                      {fmt(profit, a.currency)}
                    </div>
                  </div>
                </div>

                <div className="asset-card-foot">
                  <span className="asset-card-label">Rentabilidade</span>
                  <span className={`a-rent ${a.rent == null ? '' : a.rent >= 0 ? 'up' : 'down'}`}>
                    {a.rent == null ? '—' : `${a.rent >= 0 ? '+' : ''}${a.rent.toFixed(1)}%`}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <NewAssetModal
        open={!!editingAsset}
        asset={editingAsset}
        banks={banks}
        investmentAccounts={investmentAccounts}
        onClose={() => setEditingAsset(null)}
        onSaved={() => {
          setEditingAsset(null);
          reload();
        }}
      />

      <AssetDetailModal open={!!detailAsset} asset={detailAsset} onClose={() => setDetailAsset(null)} />
    </div>
  );
}
