import datetime as dt
from decimal import Decimal, ROUND_HALF_UP

from flask import Blueprint, g, request
from sqlalchemy.orm import selectinload

from app.auth_decorator import login_required
from app.errors import ApiError
from app.extensions import commit_if_dirty, db
from app.models import Account, Asset, AssetTransaction, Bank, InvestmentAccount, Transaction
from app.models.investment import ASSET_TYPES, FIXED_INCOME_TYPES
from app.services.finance_service import add_months, recalc_account_balance
from app.services.crypto_service import COINGECKO_VS_CURRENCIES, SUPPORTED_CRYPTOCURRENCIES, resolve_symbol
from app.services.computed_cache_service import get_or_compute
from app.services.fixed_income_service import position_snapshot, redemption_quantity
from app.services.market_data_service import trigger_refresh_for_current_user
from app.services.quotes_service import convert_to_brl, get_brl_rates
from app.services.stock_service import YAHOO_CURRENCY_SUFFIX
from app.services.category_service import get_or_create_transfer_category
from app.services.portfolio_service import (
    UNIT_PRICE_PLACES,
    UNIT_QUANTITY_EPSILON,
    apply_cached_crypto_prices,
    apply_cached_stock_prices,
    asset_position,
    build_profit_evolution,
    compute_asset_evolution,
    effective_transactions,
    fixed_income_ledger,
    fixed_income_ordered_txs,
    fixed_income_realized,
    is_value_based,
    merge_into_single_lot,
    first_of_month,
    owned_asset,
    owned_investment_accounts,
    profit_evolution_fingerprint,
    resolve_market_events_for_account,
    resolve_market_events_for_assets,
    settle_all_matured_fixed_income,
    units_realized,
)

investments_bp = Blueprint("investments", __name__)


def _asset_to_dict(
    asset: Asset, splits_by_asset_id=None, merges_by_target_asset_id=None, merge_cutoff_by_asset_id=None
):
    data = asset.to_dict()
    data["position"] = asset_position(asset, splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id)
    data["archived"] = data["position"]["quantity"] <= 0
    currency = asset.investment_account.account.currency
    data["currency"] = currency
    data["price_auto_updated"] = (
        asset.type == "cripto" and resolve_symbol(asset.code) is not None and currency in COINGECKO_VS_CURRENCIES
    ) or (asset.type in ("acoes", "fii") and bool(asset.code) and currency in YAHOO_CURRENCY_SUFFIX)
    last_buy = next(
        (tx for tx in reversed(asset.asset_transactions) if tx.type == "buy" and tx.fixed_income_rate_pct is not None),
        None,
    )
    data["fixed_income_last_rate_pct"] = float(last_buy.fixed_income_rate_pct) if last_buy else None
    data["fixed_income_avg_rate_pct"] = _fixed_income_avg_rate_pct(asset)
    return data


def _fixed_income_avg_rate_pct(asset: Asset):
    """Taxa media ponderada pelo valor investido de cada lote de compra
    (quantidade * preco unitario + taxas), so' considerando lotes com taxa
    propria gravada. Usada apenas como informacao de exibicao (ex: quando um
    ativo tem varias compras em taxas diferentes, como titulos Tesouro
    Renda+) - o calculo de valor atual sempre usa a taxa de cada lote
    individualmente, nunca essa media."""
    weighted_sum = Decimal("0")
    total_invested = Decimal("0")
    for tx in asset.asset_transactions:
        if tx.type != "buy" or tx.fixed_income_rate_pct is None:
            continue
        lot_invested = tx.quantity * tx.unit_price + tx.fee_amount
        weighted_sum += lot_invested * tx.fixed_income_rate_pct
        total_invested += lot_invested

    if total_invested <= 0:
        return None
    return float(weighted_sum / total_invested)


# --- Renda fixa "por valor" -------------------------------------------------
# Pre-fixado e pos-fixado CDI/Selic sao lancados so' por valor (aporte e
# resgate); ver fixed_income_service para o calculo do resgate proporcional.

CURRENCY_SYMBOLS = {"BRL": "R$", "USD": "US$", "EUR": "€"}
PARTIAL_REDEMPTION_MARKER = UNIT_QUANTITY_EPSILON
FULL_REDEMPTION_MARKER = Decimal("1000000000")


def _format_money(value, currency):
    text = f"{Decimal(value):,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return f"{CURRENCY_SYMBOLS.get(currency, currency)} {text}"


def _value_based_amount(data):
    """Valor informado pelo usuario. Clientes antigos ainda mandam
    quantity * unit_price - aceito como o mesmo valor."""
    raw = data.get("amount")
    if raw in (None, ""):
        if data.get("quantity") and data.get("unit_price"):
            raw = Decimal(str(data["quantity"])) * Decimal(str(data["unit_price"]))
        else:
            raise ApiError("Valor é obrigatório", 400)
    amount = Decimal(str(raw)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    if amount <= 0:
        raise ApiError("Valor deve ser maior que zero", 400)
    return amount


def _value_based_quantity_and_price(kind, data):
    """(quantidade, preco unitario) gravados para uma operacao por valor.
    Aporte: 1 unidade pelo valor. Resgate: valores provisorios, trocados por
    _sync_fixed_income_redemptions pela quantidade derivada da fracao
    resgatada (`redeem_all` marca o resgate da posicao inteira)."""
    amount = _value_based_amount(data)
    if kind == "buy":
        return Decimal("1"), amount
    return (FULL_REDEMPTION_MARKER if data.get("redeem_all") else PARTIAL_REDEMPTION_MARKER), amount


def _sync_fixed_income_redemptions(asset):
    """Valida e normaliza os resgates de um ativo por valor, depois de uma
    criacao/edicao/exclusao de operacao (ja flushada, ainda sem commit): cada
    resgate guarda a quantidade derivada que corresponde a fracao do valor que
    saiu, e nenhum resgate pode passar do saldo estimado da posicao na data.
    Em caso de erro desfaz a transacao inteira."""
    txs = fixed_income_ordered_txs(asset, fresh=True)
    _, _, results = fixed_income_ledger(asset, txs)
    results_by_key = {result.key: result for result in results}
    currency = asset.investment_account.account.currency

    open_quantity = Decimal("0")
    for tx in txs:
        if tx.type == "buy":
            open_quantity += tx.quantity
            continue

        result = results_by_key[tx.id]
        if result.exceeds or open_quantity <= 0:
            if result.value_before <= 0 or open_quantity <= 0:
                message = f"Não há saldo nesta posição em {tx.date:%d/%m/%Y} para resgatar"
            else:
                message = (
                    f"O resgate de {_format_money(result.amount, currency)} em {tx.date:%d/%m/%Y} é maior que o "
                    f"saldo estimado da posição nessa data ({_format_money(result.value_before, currency)})"
                )
            db.session.rollback()
            raise ApiError(message, 400)

        sold = redemption_quantity(open_quantity, result)
        tx.quantity = sold
        tx.unit_price = (result.amount / sold).quantize(UNIT_PRICE_PLACES, rounding=ROUND_HALF_UP)
        open_quantity -= sold

    db.session.flush()


@investments_bp.get("/assets")
@login_required
def list_assets():
    settle_all_matured_fixed_income(g.current_user.id)

    inv_accounts = owned_investment_accounts(g.current_user.id)
    inv_account_ids = [ia.id for ia in inv_accounts]
    account_ids = [ia.account_id for ia in inv_accounts]
    accounts_by_id = {a.id: a for a in Account.query.filter(Account.id.in_(account_ids)).all()}
    currency_by_ia_id = {ia.id: accounts_by_id[ia.account_id].currency for ia in inv_accounts}
    all_assets = (
        Asset.query.filter(Asset.investment_account_id.in_(inv_account_ids))
        .options(selectinload(Asset.asset_transactions), selectinload(Asset.dividends))
        .all()
        if inv_account_ids
        else []
    )
    splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id = resolve_market_events_for_assets(
        all_assets
    )
    # resolve_market_events_for_assets pode ter criado (via flush) um Asset
    # de destino que ainda nao estava em all_assets - garante que ele entra
    # na resposta tambem.
    known_ids = {a.id for a in all_assets}
    missing_target_ids = [tid for tid in merges_by_target_asset_id if tid not in known_ids]
    if missing_target_ids:
        new_targets = (
            Asset.query.filter(Asset.id.in_(missing_target_ids))
            .options(selectinload(Asset.asset_transactions), selectinload(Asset.dividends))
            .all()
        )
        all_assets.extend(new_targets)
        commit_if_dirty()
    else:
        db.session.flush()

    apply_cached_crypto_prices(all_assets, currency_by_ia_id)
    apply_cached_stock_prices(all_assets, currency_by_ia_id)

    active, archived = [], []
    for asset in all_assets:
        data = _asset_to_dict(asset, splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id)
        (archived if data["position"]["quantity"] <= 0 else active).append(data)
    return {"assets": active, "archived_assets": archived}


@investments_bp.get("/assets/light")
@login_required
def list_assets_light():
    """Versao minima de GET /assets: so' id/code/name/type/investment_account_id
    e a quantidade liquida (soma simples de compra-venda, SEM aplicar
    splits/fusoes de mercado). Usada por telas que so' precisam identificar
    ativos existentes para o usuario escolher (ex: PickAssetModal em Compras
    e vendas) - a rota completa recalcula preco medio, rentabilidade e bate
    no cache de cotacoes para TODOS os ativos a cada chamada, o que e' um
    custo desnecessario so' para popular um dropdown de nomes.

    A quantidade aqui pode divergir ligeiramente da quantidade "oficial" (ver
    asset_position) em torno de um evento de split/fusao ainda nao
    processado, mas serve bem para o unico uso que faz dela: filtrar quais
    ativos ainda tem posicao > 0 ao vender (o modal so' usa isso como
    contagem grosseira, a validacao real de quantidade acontece no backend
    ao confirmar a venda)."""
    inv_accounts = owned_investment_accounts(g.current_user.id)
    inv_account_ids = [ia.id for ia in inv_accounts]
    if not inv_account_ids:
        return {"assets": []}

    account_ids = [ia.account_id for ia in inv_accounts]
    accounts_by_id = {a.id: a for a in Account.query.filter(Account.id.in_(account_ids)).all()}
    currency_by_ia_id = {ia.id: accounts_by_id[ia.account_id].currency for ia in inv_accounts}

    net_qty_by_asset_id = dict(
        db.session.query(
            AssetTransaction.asset_id,
            db.func.sum(
                db.case((AssetTransaction.type == "buy", AssetTransaction.quantity), else_=-AssetTransaction.quantity)
            ),
        )
        .join(Asset, Asset.id == AssetTransaction.asset_id)
        .filter(Asset.investment_account_id.in_(inv_account_ids))
        .group_by(AssetTransaction.asset_id)
        .all()
    )

    assets = Asset.query.filter(Asset.investment_account_id.in_(inv_account_ids)).all()

    # Taxa da ultima compra de cada ativo (sugestao no formulario de aporte).
    last_rate_by_asset_id = {}
    for asset_id, rate in (
        db.session.query(AssetTransaction.asset_id, AssetTransaction.fixed_income_rate_pct)
        .join(Asset, Asset.id == AssetTransaction.asset_id)
        .filter(
            Asset.investment_account_id.in_(inv_account_ids),
            AssetTransaction.type == "buy",
            AssetTransaction.fixed_income_rate_pct.isnot(None),
        )
        .order_by(AssetTransaction.date, AssetTransaction.created_at)
        .all()
    ):
        last_rate_by_asset_id[asset_id] = float(rate)

    # Os campos de renda fixa decidem qual formulario de compra/venda abrir
    # (por valor ou por quantidade) - ver isValueBasedFixedIncome no frontend.
    return {
        "assets": [
            {
                "id": str(a.id),
                "code": a.code,
                "name": a.name,
                "type": a.type,
                "investment_account_id": str(a.investment_account_id),
                "currency": currency_by_ia_id.get(a.investment_account_id),
                "position": {"quantity": float(net_qty_by_asset_id.get(a.id, 0))},
                "fixed_income_type": a.fixed_income_type,
                "fixed_income_indexer": a.fixed_income_indexer,
                "fixed_income_rate_pct": float(a.fixed_income_rate_pct) if a.fixed_income_rate_pct is not None else None,
                "fixed_income_last_rate_pct": last_rate_by_asset_id.get(a.id),
                "maturity_date": a.maturity_date.isoformat() if a.maturity_date else None,
            }
            for a in assets
        ]
    }


@investments_bp.post("/refresh-market-data")
@login_required
def refresh_market_data():
    """Dispara em background a atualizacao do cache de precos/taxas externas
    (cripto via CoinGecko, acoes/FII via Yahoo Finance, CDI/Selic e cambio
    via Banco Central) usado pelos ativos do usuario. Unico lugar que
    dispara esse warm-up - chamado pelo
    frontend uma vez por carregamento do app (ver DataContext.reloadAll),
    mesmo antes do usuario abrir a pagina de investimentos. GET /assets e
    GET /summary so' leem o cache ja existente (nunca disparam refresh
    sozinhos), entao respondem na hora mesmo que o warm-up ainda esteja
    rodando. Responde imediatamente, sem esperar a atualizacao terminar."""
    trigger_refresh_for_current_user()
    return {"ok": True}


@investments_bp.get("/crypto-symbols")
@login_required
def list_crypto_symbols():
    symbols = [{"code": symbol, "name": info["name"]} for symbol, info in SUPPORTED_CRYPTOCURRENCIES.items()]
    symbols.sort(key=lambda s: s["name"])
    return {"symbols": symbols}


@investments_bp.get("/asset-transactions")
@login_required
def list_asset_transactions():
    bank_id = request.args.get("bank_id")

    ia_query = (
        InvestmentAccount.query.join(Account, Account.id == InvestmentAccount.account_id)
        .filter(Account.user_id == g.current_user.id)
    )
    if bank_id:
        ia_query = ia_query.filter(Account.bank_id == bank_id)
    inv_account_ids = [ia.id for ia in ia_query.all()]

    owned_assets = (
        Asset.query.filter(Asset.investment_account_id.in_(inv_account_ids)).all()
        if inv_account_ids
        else []
    )
    assets_by_id = {a.id: a for a in owned_assets}
    asset_ids = list(assets_by_id.keys())

    asset_id = request.args.get("asset_id")
    if asset_id:
        asset_ids = [aid for aid in asset_ids if str(aid) == asset_id]

    search = (request.args.get("search") or "").strip().lower()
    if search:
        asset_ids = [
            aid
            for aid in asset_ids
            if search in (assets_by_id[aid].code or "").lower() or search in (assets_by_id[aid].name or "").lower()
        ]

    if not asset_ids:
        return {"asset_transactions": [], "total": 0, "page": 1, "page_size": 15}

    inherited_rows = []
    if asset_id:
        target_asset = assets_by_id.get(next((a for a in asset_ids), None))
        if target_asset is not None:
            all_account_assets = (
                Asset.query.filter(Asset.investment_account_id == target_asset.investment_account_id)
                .options(selectinload(Asset.asset_transactions), selectinload(Asset.dividends))
                .all()
            )
            splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id = resolve_market_events_for_assets(
                all_account_assets
            )
            commit_if_dirty()
            for event, source_asset in merges_by_target_asset_id.get(target_asset.id, []):
                source_effective = effective_transactions(
                    source_asset, splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id
                )
                merged_tx = merge_into_single_lot(source_effective, event.ratio, event.date)
                if merged_tx is None:
                    continue
                inherited_rows.append(
                    {
                        "id": None,
                        "asset_id": str(target_asset.id),
                        "transaction_id": None,
                        "type": merged_tx.type,
                        "date": merged_tx.date.isoformat(),
                        "quantity": float(merged_tx.quantity),
                        "unit_price": float(merged_tx.unit_price),
                        "total_amount": float(merged_tx.quantity * merged_tx.unit_price),
                        "fee_amount": 0.0,
                        "note_id": None,
                        "fixed_income_rate_pct": None,
                        "asset": target_asset.to_dict(),
                        "inherited_from": source_asset.code or source_asset.name,
                    }
                )

    query = AssetTransaction.query.filter(AssetTransaction.asset_id.in_(asset_ids))

    tx_type = request.args.get("type")
    if tx_type in ("buy", "sell"):
        query = query.filter(AssetTransaction.type == tx_type)

    date_from = request.args.get("date_from")
    date_to = request.args.get("date_to")
    if date_from:
        query = query.filter(AssetTransaction.date >= dt.date.fromisoformat(date_from))
        inherited_rows = [r for r in inherited_rows if r["date"] >= date_from]
    if date_to:
        query = query.filter(AssetTransaction.date <= dt.date.fromisoformat(date_to))
        inherited_rows = [r for r in inherited_rows if r["date"] <= date_to]
    if tx_type in ("buy", "sell"):
        inherited_rows = [r for r in inherited_rows if r["type"] == tx_type]

    query = query.order_by(
        AssetTransaction.date.desc(), AssetTransaction.created_at.desc(), AssetTransaction.id.desc()
    )

    def _merge_sorted(real_rows):
        combined = real_rows + inherited_rows
        combined.sort(key=lambda r: r["date"], reverse=True)
        return combined

    realized_by_asset_id = {}
    market_events = []

    def _realized_for(tx):
        """Lucro realizado de uma venda: por valor (renda fixa CDI/Selic/pre) ou
        pelo custo medio (o resto). Calculado uma vez por ativo, so' quando a
        lista tem alguma venda dele."""
        asset = assets_by_id[tx.asset_id]
        if tx.type != "sell":
            return None
        if asset.id not in realized_by_asset_id:
            if is_value_based(asset):
                realized_by_asset_id[asset.id] = fixed_income_realized(asset)
            else:
                if not market_events:
                    market_events.append(resolve_market_events_for_assets(owned_assets))
                    commit_if_dirty()
                realized_by_asset_id[asset.id] = units_realized(asset, *market_events[0])
        return realized_by_asset_id[asset.id].get(tx.id)

    legacy_limit = request.args.get("limit")
    if legacy_limit and "page" not in request.args:
        query = query.limit(int(legacy_limit))
        result = []
        for tx in query.all():
            data = tx.to_dict()
            data["asset"] = assets_by_id[tx.asset_id].to_dict()
            data["inherited_from"] = None
            data["realized"] = _realized_for(tx)
            result.append(data)
        result = _merge_sorted(result)
        return {"asset_transactions": result, "total": len(result), "page": 1, "page_size": len(result) or 15}

    page = int(request.args.get("page", 1))
    page_size = min(int(request.args.get("page_size", 15)), 100)
    total = query.count() + len(inherited_rows)
    items = query.offset((page - 1) * page_size).limit(page_size).all()

    result = []
    for tx in items:
        data = tx.to_dict()
        data["asset"] = assets_by_id[tx.asset_id].to_dict()
        data["inherited_from"] = None
        data["realized"] = _realized_for(tx)
        result.append(data)
    # inherited_rows so' e' populado quando asset_id e' um unico ativo (merge
    # target) - volume tipicamente pequeno, mesclado direto na pagina atual
    # em vez de paginar separadamente.
    if page == 1:
        result = _merge_sorted(result)
    return {"asset_transactions": result, "total": total, "page": page, "page_size": page_size}


@investments_bp.get("/assets/<uuid:asset_id>/evolution")
@login_required
def asset_evolution(asset_id):
    asset = owned_asset(asset_id, g.current_user.id)
    if asset is None:
        raise ApiError("Ativo não encontrado", 404)

    # Resolve eventos de mercado usando TODOS os ativos do usuario (nao so'
    # este), ja que o historico efetivo deste ativo pode depender de um
    # ativo de origem de fusao que e' um Asset diferente.
    inv_accounts = owned_investment_accounts(g.current_user.id)
    inv_account_ids = [ia.id for ia in inv_accounts]
    all_assets = (
        Asset.query.filter(Asset.investment_account_id.in_(inv_account_ids))
        .options(selectinload(Asset.asset_transactions), selectinload(Asset.dividends))
        .all()
        if inv_account_ids
        else [asset]
    )
    splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id = resolve_market_events_for_assets(
        all_assets
    )
    commit_if_dirty()

    effective_txs = effective_transactions(
        asset, splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id
    )
    if not effective_txs:
        return {"evolution": []}

    today = dt.date.today()
    earliest_date = min(tx.date for tx in effective_txs)
    cursor = first_of_month(earliest_date)
    last = first_of_month(today)
    months = []
    while cursor <= last:
        months.append(cursor)
        cursor = add_months(cursor, 1)

    accounts_by_ia_id = {asset.investment_account_id: asset.investment_account.account}
    currency_by_ia_id = {k: v.currency for k, v in accounts_by_ia_id.items()}
    # list_assets aplica o preco cacheado antes de montar a resposta - sem
    # isso aqui, current_unit_price fica None em memoria para ativos sem
    # preco salvo persistentemente, e o fallback em compute_asset_evolution
    # cai no cost_basis (investido), fazendo "atual" bater com "investido".
    apply_cached_crypto_prices([asset], currency_by_ia_id)
    apply_cached_stock_prices([asset], currency_by_ia_id)

    position = asset_position(asset, splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id)
    current_amount_by_asset_id = {str(asset.id): position["current_amount"]}

    # fx_rates=None e bank_filter=None mantem o valor na moeda nativa do
    # ativo (sem conversao BRL) - consistente com a mesma convencao usada em
    # investments_summary quando um bank_id especifico e' filtrado.
    evolution = compute_asset_evolution(
        [asset],
        months,
        today,
        current_amount_by_asset_id,
        fx_rates=None,
        bank_filter=None,
        accounts_by_ia_id=accounts_by_ia_id,
        exact_first_day=True,
        splits_by_asset_id=splits_by_asset_id,
        merges_by_target_asset_id=merges_by_target_asset_id,
        merge_cutoff_by_asset_id=merge_cutoff_by_asset_id,
    )
    return {"evolution": evolution}


@investments_bp.get("/summary")
@login_required
def investments_summary():
    settle_all_matured_fixed_income(g.current_user.id)

    bank_filter = request.args.get("bank_id")

    inv_accounts = owned_investment_accounts(g.current_user.id)
    inv_account_ids = [ia.id for ia in inv_accounts]
    if not inv_account_ids:
        return {
            "assets": [],
            "unallocated_by_bank": [],
            "invested_by_bank": [],
            "total_transferred": 0,
            "total_invested": 0,
            "total_allocated_cost": 0,
            "total_unallocated": 0,
            "rentability_total": None,
            "rentability_last_month": None,
            "rentability_last_year": None,
            "fx_rates": None,
            "fx_updated_at": None,
        }

    account_ids = [ia.account_id for ia in inv_accounts]
    accounts_by_id = {a.id: a for a in Account.query.filter(Account.id.in_(account_ids)).all()}
    accounts_by_ia_id = {ia.id: accounts_by_id[ia.account_id] for ia in inv_accounts}

    bank_ids = {a.bank_id for a in accounts_by_id.values()}
    banks_by_id = {b.id: b for b in Bank.query.filter(Bank.id.in_(bank_ids)).all()}

    # Sem filtro de corretora ("todas"), valores em moeda estrangeira sao
    # convertidos para BRL pela cotacao atual para poder somar com o resto da
    # carteira. Com uma corretora especifica selecionada, mostra na moeda dela.
    fx_rates, fx_updated_at = (get_brl_rates() if not bank_filter else (None, None))

    def _to_brl(value, currency):
        if value is None:
            return None
        return float(convert_to_brl(Decimal(str(value)), currency, fx_rates))

    all_assets = (
        Asset.query.filter(Asset.investment_account_id.in_(inv_account_ids))
        .options(selectinload(Asset.asset_transactions), selectinload(Asset.dividends))
        .all()
    )
    splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id = resolve_market_events_for_assets(
        all_assets
    )
    known_ids = {a.id for a in all_assets}
    missing_target_ids = [tid for tid in merges_by_target_asset_id if tid not in known_ids]
    if missing_target_ids:
        new_targets = (
            Asset.query.filter(Asset.id.in_(missing_target_ids))
            .options(selectinload(Asset.asset_transactions), selectinload(Asset.dividends))
            .all()
        )
        all_assets.extend(new_targets)
        commit_if_dirty()
    else:
        db.session.flush()

    currency_by_ia_id_all = {ia.id: accounts_by_ia_id[ia.id].currency for ia in inv_accounts}
    apply_cached_crypto_prices(all_assets, currency_by_ia_id_all)
    apply_cached_stock_prices(all_assets, currency_by_ia_id_all)
    assets_result = []
    for asset in all_assets:
        account = accounts_by_ia_id[asset.investment_account_id]
        if bank_filter and str(account.bank_id) != bank_filter:
            continue
        bank = banks_by_id.get(account.bank_id)
        data = asset.to_dict()
        position = asset_position(asset, splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id)
        data["position"] = position
        data["bank_id"] = str(account.bank_id)
        data["bank_name"] = bank.name if bank else None
        data["bank_color"] = bank.color_hex if bank else None
        data["currency"] = account.currency
        if not bank_filter and account.currency != "BRL":
            position["invested_amount_original"] = position["invested_amount"]
            position["current_amount_original"] = position["current_amount"]
            position["dividends_total_original"] = position["dividends_total"]
            converted_invested = _to_brl(position["invested_amount"], account.currency)
            position["invested_amount"] = converted_invested if converted_invested is not None else position["invested_amount"]
            position["current_amount"] = _to_brl(position["current_amount"], account.currency)
            converted_dividends = _to_brl(position["dividends_total"], account.currency)
            position["dividends_total"] = converted_dividends if converted_dividends is not None else position["dividends_total"]
        assets_result.append(data)

    # UMA UNICA query com account_id IN (...) para todas as contas de
    # investimento, em vez de uma query por conta dentro do loop abaixo (N+1
    # - com poucas contas ja bastava para dominar o tempo da rota, uma ida ao
    # banco de cada vez). Indexado por (account_id, tx_type) em memoria.
    all_transfer_txs_by_key = {}
    if account_ids:
        for tx in Transaction.query.filter(
            Transaction.account_id.in_(account_ids),
            Transaction.is_transfer.is_(True),
            Transaction.status == "confirmed",
            ~Transaction.description.startswith("Compra "),
            ~Transaction.description.startswith("Venda "),
            ~Transaction.description.startswith("Provento "),
        ).all():
            all_transfer_txs_by_key.setdefault((tx.account_id, tx.type), []).append(tx)

    def _transfer_txs(account, tx_type):
        return all_transfer_txs_by_key.get((account.id, tx_type), [])

    def _transfer_flow(account, tx_type):
        return sum((tx.amount for tx in _transfer_txs(account, tx_type)), Decimal("0"))

    def _transfer_flow_brl(account, tx_type):
        """Soma os aportes convertidos para BRL usando o cambio registrado em
        cada transacao (custo real de aquisicao da moeda), nao a cotacao
        atual - transacoes antigas sem exchange_rate caem na cotacao atual
        como fallback.
        `tx.exchange_rate` e' gravado como BRL->moeda_destino (quantas
        unidades da moeda estrangeira 1 BRL compra - ver _resolve_transfer_amounts
        em transactions.py: dest_amount = amount_brl * exchange_rate), entao
        pra voltar de `tx.amount` (na moeda estrangeira) para BRL e' preciso
        dividir pelo cambio, nao multiplicar."""
        total = Decimal("0")
        for tx in _transfer_txs(account, tx_type):
            if tx.exchange_rate:
                total += tx.amount / tx.exchange_rate
            else:
                total += Decimal(str(_to_brl(float(tx.amount), account.currency)))
        return total

    unallocated_by_bank = []
    invested_by_bank = []
    total_unallocated = Decimal("0")
    total_transferred = Decimal("0")
    total_invested = Decimal("0")
    for ia in inv_accounts:
        account = accounts_by_ia_id[ia.id]
        if bank_filter and str(account.bank_id) != bank_filter:
            continue

        net_transferred = _transfer_flow(account, "income") - _transfer_flow(account, "expense")
        total_transferred += net_transferred
        ia_invested = net_transferred
        if not bank_filter and account.currency != "BRL":
            ia_invested_brl = _transfer_flow_brl(account, "income") - _transfer_flow_brl(account, "expense")
        else:
            ia_invested_brl = ia_invested

        total_invested += ia_invested_brl
        bank_for_ia = banks_by_id.get(account.bank_id)
        invested_by_bank.append(
            {
                "bank_id": str(account.bank_id),
                "bank_name": bank_for_ia.name if bank_for_ia else None,
                "bank_color": bank_for_ia.color_hex if bank_for_ia else None,
                "value": float(ia_invested_brl),
                "value_original": float(ia_invested) if account.currency != "BRL" else None,
                "currency": account.currency,
            }
        )

        if account.balance <= 0:
            continue
        bank = banks_by_id.get(account.bank_id)
        balance_brl = Decimal(str(_to_brl(float(account.balance), account.currency))) if not bank_filter and account.currency != "BRL" else account.balance
        total_unallocated += balance_brl
        unallocated_by_bank.append(
            {
                "bank_id": str(account.bank_id),
                "bank_name": bank.name if bank else None,
                "bank_color": bank.color_hex if bank else None,
                "balance": float(balance_brl),
                "balance_original": float(account.balance) if account.currency != "BRL" else None,
                "currency": account.currency,
            }
        )

    active_assets_result = [a for a in assets_result if a["position"]["quantity"] > 0]
    allocated_cost_basis = sum(
        (Decimal(str(a["position"]["invested_amount"])) for a in active_assets_result), Decimal("0")
    )
    total_current = sum(
        (Decimal(str(a["position"]["current_amount"] if a["position"]["current_amount"] is not None else a["position"]["invested_amount"])) for a in active_assets_result),
        Decimal("0"),
    )
    total_dividends = sum((Decimal(str(a["position"]["dividends_total"])) for a in active_assets_result), Decimal("0"))

    rentability_total = (
        float(((total_current + total_dividends - allocated_cost_basis) / allocated_cost_basis) * 100)
        if allocated_cost_basis > 0
        else None
    )

    return {
        "assets": assets_result,
        "unallocated_by_bank": unallocated_by_bank,
        "invested_by_bank": invested_by_bank,
        "total_transferred": float(total_transferred),
        "total_invested": float(total_invested),
        "total_allocated_cost": float(allocated_cost_basis),
        "total_unallocated": float(total_unallocated),
        "rentability_total": rentability_total,
        "rentability_last_month": None,
        "rentability_last_year": None,
        "fx_rates": fx_rates,
        "fx_updated_at": fx_updated_at.isoformat() if fx_updated_at else None,
    }


@investments_bp.get("/profit-evolution")
@login_required
def investments_profit_evolution():
    """Serie mensal {year, month, invested, current, cash, contributed,
    profit} do portfolio inteiro (todas as corretoras - sem filtro de banco,
    ja que lucro so' faz sentido consolidado). profit = current + cash -
    contributed, ou seja "o que eu teria se liquidasse tudo hoje, menos o que
    eu coloquei" (formula acertada com o usuario - dividendo reinvestido ou
    parado em caixa ja fica embutido em current/cash, nao e' somado a parte).

    Endpoint separado do /summary porque reconstruir o historico mensal (via
    compute_asset_evolution, que ja bate em stock_prices/crypto_prices e
    projeta renda fixa) e' bem mais pesado que o resto do summary, que so'
    olha o estado de hoje - isolado aqui pra nao atrasar o carregamento do
    resto da pagina de investimentos.

    Com `bank_id`, a serie e' so' das contas dessa corretora (sempre em BRL).
    Cada mes traz tambem `cdi`: o rendimento do CDI no mes (%), referencia para
    a rentabilidade da carteira pelo metodo de cotas, feita na tela."""
    settle_all_matured_fixed_income(g.current_user.id)

    bank_filter = request.args.get("bank_id")
    inv_accounts = owned_investment_accounts(g.current_user.id)
    if bank_filter:
        inv_accounts = [ia for ia in inv_accounts if str(ia.account.bank_id) == bank_filter]
    if not inv_accounts:
        return {"evolution": []}

    # Resultado pre-calculado (tabela computed_cache) enquanto os dados de
    # entrada nao mudarem: reconstruir o historico mensal inteiro e' a conta
    # mais pesada do app, e so' muda com uma operacao/cotacao nova.
    fingerprint = profit_evolution_fingerprint(inv_accounts)
    return get_or_compute(
        g.current_user.id,
        "investments.profit_evolution" + (f":{bank_filter}" if bank_filter else ""),
        fingerprint,
        lambda: build_profit_evolution(inv_accounts),
    )


def _parse_fixed_income_fields(data, required):
    """Valida e extrai os campos de renda fixa do payload. Quando `required`
    e True (criacao de ativo renda_fixa), exige tipo, vencimento e a info
    especifica de cada modalidade. Na edicao (`required=False`) os campos sao
    aceitos e salvos livremente, sem exigir nada - existe para permitir
    corrigir ativos antigos que nao tinham essas colunas."""
    result = {}

    if "fixed_income_type" in data or required:
        fi_type = data.get("fixed_income_type")
        if required and fi_type not in FIXED_INCOME_TYPES:
            raise ApiError("Selecione o tipo de renda fixa (pós-fixado, pré-fixado ou IPCA+)", 400)
        if fi_type is not None and fi_type not in FIXED_INCOME_TYPES:
            raise ApiError("Tipo de renda fixa inválido", 400)
        result["fixed_income_type"] = fi_type or None

    effective_type = result.get("fixed_income_type", data.get("fixed_income_type"))

    if "fixed_income_indexer" in data or (required and effective_type == "pos_fixado"):
        indexer = (data.get("fixed_income_indexer") or "").strip() or None
        if required and effective_type == "pos_fixado" and not indexer:
            raise ApiError("Informe o indexador (ex.: CDI, Selic)", 400)
        result["fixed_income_indexer"] = indexer

    if "fixed_income_rate_pct" in data or (required and effective_type in ("pos_fixado", "pre_fixado", "ipca")):
        rate = data.get("fixed_income_rate_pct")
        if required and rate in (None, ""):
            raise ApiError("Informe a taxa", 400)
        result["fixed_income_rate_pct"] = Decimal(str(rate)) if rate not in (None, "") else None

    if "maturity_date" in data or required:
        maturity_raw = data.get("maturity_date")
        if required and not maturity_raw:
            raise ApiError("Informe a data de vencimento", 400)
        result["maturity_date"] = dt.date.fromisoformat(maturity_raw) if maturity_raw else None

    return result


@investments_bp.post("/assets")
@login_required
def create_asset():
    data = request.get_json(silent=True) or {}
    investment_account_id = data.get("investment_account_id")
    name = (data.get("name") or "").strip()
    code = (data.get("code") or "").strip() or None
    asset_type = data.get("type")

    if not name:
        raise ApiError("Nome do ativo é obrigatório", 400)
    if asset_type not in ASSET_TYPES:
        raise ApiError("Categoria do ativo inválida", 400)

    ia = InvestmentAccount.query.join(Account, Account.id == InvestmentAccount.account_id).filter(
        InvestmentAccount.id == investment_account_id, Account.user_id == g.current_user.id
    ).first()
    if ia is None:
        raise ApiError("Conta de investimento não encontrada", 404)

    fixed_income_fields = _parse_fixed_income_fields(data, required=asset_type == "renda_fixa")

    asset = Asset(investment_account_id=ia.id, type=asset_type, code=code, name=name, **fixed_income_fields)
    db.session.add(asset)
    db.session.commit()
    return {"asset": _asset_to_dict(asset)}, 201


@investments_bp.patch("/assets/<uuid:asset_id>")
@login_required
def update_asset(asset_id):
    asset = owned_asset(asset_id, g.current_user.id)
    if asset is None:
        raise ApiError("Ativo não encontrado", 404)

    data = request.get_json(silent=True) or {}
    if "name" in data:
        name = (data["name"] or "").strip()
        if not name:
            raise ApiError("Nome do ativo é obrigatório", 400)
        asset.name = name
    if "code" in data:
        asset.code = (data["code"] or "").strip() or None
    if "type" in data:
        if data["type"] not in ASSET_TYPES:
            raise ApiError("Categoria do ativo inválida", 400)
        asset.type = data["type"]
    if "investment_account_id" in data:
        ia = InvestmentAccount.query.join(Account, Account.id == InvestmentAccount.account_id).filter(
            InvestmentAccount.id == data["investment_account_id"], Account.user_id == g.current_user.id
        ).first()
        if ia is None:
            raise ApiError("Conta de investimento não encontrada", 404)
        asset.investment_account_id = ia.id
    if "current_unit_price" in data:
        currency = asset.investment_account.account.currency
        if asset.type == "cripto" and resolve_symbol(asset.code) is not None and currency in COINGECKO_VS_CURRENCIES:
            raise ApiError("Preço de cripto reconhecida é atualizado automaticamente e não pode ser editado", 400)
        price = data["current_unit_price"]
        asset.current_unit_price = Decimal(str(price)) if price not in (None, "") else None

    for field, value in _parse_fixed_income_fields(data, required=False).items():
        setattr(asset, field, value)

    db.session.commit()
    return {"asset": _asset_to_dict(asset)}


@investments_bp.delete("/assets/<uuid:asset_id>")
@login_required
def delete_asset(asset_id):
    asset = owned_asset(asset_id, g.current_user.id)
    if asset is None:
        raise ApiError("Ativo não encontrado", 404)
    if asset.asset_transactions:
        raise ApiError("Não é possível excluir um ativo com compras ou vendas registradas", 400)

    db.session.delete(asset)
    db.session.commit()
    return {"ok": True}


def _create_asset_transaction(asset, kind, data):
    value_based = is_value_based(asset)
    date_raw = data.get("date")
    quantity = data.get("quantity")
    unit_price = data.get("unit_price")
    if value_based:
        quantity, unit_price = _value_based_quantity_and_price(kind, data)
    fee_amount = data.get("fee_amount") or 0
    note_id = (data.get("note_id") or "").strip() or None
    rate_raw = data.get("fixed_income_rate_pct")

    if not date_raw:
        raise ApiError("Data é obrigatória", 400)
    if not quantity or Decimal(str(quantity)) <= 0:
        raise ApiError("Quantidade deve ser maior que zero", 400)
    if not unit_price or Decimal(str(unit_price)) <= 0:
        raise ApiError("Valor unitário deve ser maior que zero", 400)
    if Decimal(str(fee_amount)) < 0:
        raise ApiError("Taxa não pode ser negativa", 400)
    if kind == "buy" and asset.type == "renda_fixa" and asset.fixed_income_type in ("pre_fixado", "pos_fixado", "ipca"):
        if rate_raw in (None, ""):
            raise ApiError("Informe a taxa contratada nesta compra", 400)

    quantity = Decimal(str(quantity))
    unit_price = Decimal(str(unit_price))
    fee_amount = Decimal(str(fee_amount)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    # Por valor: unit_price e' o proprio valor informado (quantity e' provisoria).
    base_amount = unit_price if value_based else quantity * unit_price
    trade_date = dt.date.fromisoformat(date_raw)

    if kind == "buy" and asset.type == "renda_fixa" and asset.maturity_date is not None:
        if trade_date > asset.maturity_date:
            raise ApiError("Data de compra não pode ser posterior ao vencimento do título", 400)

    account = asset.investment_account.account
    category = get_or_create_transfer_category(g.current_user.id)

    splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id = resolve_market_events_for_account(
        asset.investment_account_id
    )
    merge_cutoff = merge_cutoff_by_asset_id.get(asset.id)
    if merge_cutoff is not None and trade_date < merge_cutoff:
        raise ApiError(
            "Esta data é anterior à incorporação deste ativo por outro — a posição até essa data já foi convertida",
            400,
        )

    if kind == "buy":
        total_amount = (base_amount + fee_amount).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        if total_amount > account.balance:
            raise ApiError("Saldo insuficiente na conta de investimento", 400)
        tx_type = "expense"
        description = f"Compra {asset.code or asset.name}"
    else:
        if fee_amount > base_amount:
            raise ApiError("Taxa não pode ser maior que o valor da venda", 400)
        total_amount = (base_amount - fee_amount).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        if not value_based:
            position = asset_position(asset, splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id)
            if quantity > Decimal(str(position["quantity"])):
                raise ApiError("Quantidade insuficiente do ativo para vender", 400)
        tx_type = "income"
        description = f"Venda {asset.code or asset.name}"

    tx = Transaction(
        user_id=g.current_user.id,
        account_id=account.id,
        category_id=category.id,
        description=description,
        amount=total_amount,
        type=tx_type,
        date=trade_date,
        payment_method="debit",
        status="confirmed",
        is_transfer=True,
    )
    db.session.add(tx)
    db.session.flush()

    asset_tx = AssetTransaction(
        asset_id=asset.id,
        transaction_id=tx.id,
        type=kind,
        date=trade_date,
        quantity=quantity,
        unit_price=unit_price,
        total_amount=total_amount,
        fee_amount=fee_amount,
        note_id=note_id,
        fixed_income_rate_pct=Decimal(str(rate_raw)) if rate_raw not in (None, "") else None,
    )
    db.session.add(asset_tx)
    db.session.flush()

    if value_based:
        _sync_fixed_income_redemptions(asset)

    recalc_account_balance(account)
    db.session.commit()
    return asset_tx


@investments_bp.post("/assets/<uuid:asset_id>/buy")
@login_required
def buy_asset(asset_id):
    asset = owned_asset(asset_id, g.current_user.id)
    if asset is None:
        raise ApiError("Ativo não encontrado", 404)

    data = request.get_json(silent=True) or {}
    asset_tx = _create_asset_transaction(asset, "buy", data)
    return {"asset_transaction": asset_tx.to_dict(), "asset": _asset_to_dict(asset)}, 201


@investments_bp.post("/assets/<uuid:asset_id>/sell")
@login_required
def sell_asset(asset_id):
    asset = owned_asset(asset_id, g.current_user.id)
    if asset is None:
        raise ApiError("Ativo não encontrado", 404)

    data = request.get_json(silent=True) or {}
    asset_tx = _create_asset_transaction(asset, "sell", data)
    return {"asset_transaction": asset_tx.to_dict(), "asset": _asset_to_dict(asset)}, 201


def _owned_asset_transaction(asset_transaction_id):
    return (
        AssetTransaction.query.join(Asset, Asset.id == AssetTransaction.asset_id)
        .join(InvestmentAccount, InvestmentAccount.id == Asset.investment_account_id)
        .join(Account, Account.id == InvestmentAccount.account_id)
        .filter(AssetTransaction.id == asset_transaction_id, Account.user_id == g.current_user.id)
        .first()
    )


@investments_bp.patch("/asset-transactions/<uuid:asset_transaction_id>")
@login_required
def update_asset_transaction(asset_transaction_id):
    asset_tx = _owned_asset_transaction(asset_transaction_id)
    if asset_tx is None:
        raise ApiError("Operação não encontrada", 404)

    data = request.get_json(silent=True) or {}
    asset = asset_tx.asset
    account = asset.investment_account.account
    tx = db.session.get(Transaction, asset_tx.transaction_id) if asset_tx.transaction_id else None

    value_based = is_value_based(asset)
    quantity = Decimal(str(data["quantity"])) if "quantity" in data else asset_tx.quantity
    unit_price = Decimal(str(data["unit_price"])) if "unit_price" in data else asset_tx.unit_price
    amount_given = value_based and ("amount" in data or ("quantity" in data and "unit_price" in data))
    if amount_given:
        quantity, unit_price = _value_based_quantity_and_price(asset_tx.type, data)
    fee_amount = (
        Decimal(str(data["fee_amount"])).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        if "fee_amount" in data
        else asset_tx.fee_amount
    )
    trade_date = dt.date.fromisoformat(data["date"]) if "date" in data else asset_tx.date
    note_id = (data["note_id"] or "").strip() or None if "note_id" in data else asset_tx.note_id
    rate_pct = (
        (Decimal(str(data["fixed_income_rate_pct"])) if data["fixed_income_rate_pct"] not in (None, "") else None)
        if "fixed_income_rate_pct" in data
        else asset_tx.fixed_income_rate_pct
    )

    if quantity <= 0:
        raise ApiError("Quantidade deve ser maior que zero", 400)
    if unit_price <= 0:
        raise ApiError("Valor unitário deve ser maior que zero", 400)
    if fee_amount < 0:
        raise ApiError("Taxa não pode ser negativa", 400)
    if asset_tx.type == "buy" and asset.type == "renda_fixa" and asset.maturity_date is not None:
        if trade_date > asset.maturity_date:
            raise ApiError("Data de compra não pode ser posterior ao vencimento do título", 400)

    if amount_given:
        base_amount = unit_price
    elif value_based:
        # sem novo valor: mantem o valor bruto ja gravado (a quantidade/preco
        # de um resgate sao derivados e so' aproximam esse valor)
        stored_fee = asset_tx.fee_amount if asset_tx.type == "buy" else -asset_tx.fee_amount
        base_amount = asset_tx.total_amount - stored_fee
    else:
        base_amount = quantity * unit_price

    if asset_tx.type == "buy":
        total_amount = (base_amount + fee_amount).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        if total_amount > account.balance + asset_tx.total_amount:
            raise ApiError("Saldo insuficiente na conta de investimento", 400)
    else:
        if fee_amount > base_amount:
            raise ApiError("Taxa não pode ser maior que o valor da venda", 400)
        total_amount = (base_amount - fee_amount).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        if not value_based:
            splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id = resolve_market_events_for_account(
                asset.investment_account_id
            )
            effective_txs = effective_transactions(
                asset, splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id
            )
            other_quantity = sum(
                (t.quantity if t.type == "buy" else -t.quantity for t in effective_txs if t.source_tx_id != asset_tx.id),
                Decimal("0"),
            )
            if quantity > other_quantity:
                raise ApiError("Quantidade insuficiente do ativo para vender", 400)

    asset_tx.quantity = quantity
    asset_tx.unit_price = unit_price
    asset_tx.fee_amount = fee_amount
    asset_tx.date = trade_date
    asset_tx.total_amount = total_amount
    asset_tx.note_id = note_id
    asset_tx.fixed_income_rate_pct = rate_pct

    if tx:
        tx.amount = total_amount
        tx.date = trade_date
        tx.description = f"{'Compra' if asset_tx.type == 'buy' else 'Venda'} {asset.code or asset.name}"

    db.session.flush()
    if value_based:
        _sync_fixed_income_redemptions(asset)
    recalc_account_balance(account)
    db.session.commit()
    return {"asset_transaction": asset_tx.to_dict(), "asset": _asset_to_dict(asset)}


@investments_bp.delete("/asset-transactions/<uuid:asset_transaction_id>")
@login_required
def delete_asset_transaction(asset_transaction_id):
    asset_tx = (
        AssetTransaction.query.join(Asset, Asset.id == AssetTransaction.asset_id)
        .join(InvestmentAccount, InvestmentAccount.id == Asset.investment_account_id)
        .join(Account, Account.id == InvestmentAccount.account_id)
        .filter(AssetTransaction.id == asset_transaction_id, Account.user_id == g.current_user.id)
        .first()
    )
    if asset_tx is None:
        raise ApiError("Operação não encontrada", 404)

    tx = db.session.get(Transaction, asset_tx.transaction_id) if asset_tx.transaction_id else None
    account = tx.account if tx else None
    asset = asset_tx.asset

    db.session.delete(asset_tx)
    db.session.flush()
    if tx:
        db.session.delete(tx)
        db.session.flush()

    if is_value_based(asset):
        _sync_fixed_income_redemptions(asset)

    if account:
        recalc_account_balance(account)
    db.session.commit()
    return {"ok": True}


@investments_bp.get("/assets/<uuid:asset_id>/redemption-preview")
@login_required
def redemption_preview(asset_id):
    """Saldo estimado (valor e principal) da posicao de um ativo por valor em
    uma data, para o formulario de resgate mostrar quanto da' pra resgatar e
    quanto do resgate seria rendimento. `exclude` ignora uma operacao (a que
    esta sendo editada)."""
    asset = owned_asset(asset_id, g.current_user.id)
    if asset is None:
        raise ApiError("Ativo não encontrado", 404)
    if not is_value_based(asset):
        raise ApiError("Este ativo não é lançado por valor", 400)

    date_raw = request.args.get("date")
    try:
        as_of = dt.date.fromisoformat(date_raw) if date_raw else dt.date.today()
    except ValueError:
        raise ApiError("Data inválida", 400)

    exclude_id = request.args.get("exclude")
    txs = [tx for tx in fixed_income_ordered_txs(asset) if str(tx.id) != exclude_id]
    value_fn, lots, _ = fixed_income_ledger(asset, txs, as_of=as_of)
    value, principal = position_snapshot(lots, as_of, value_fn)
    return {"as_of": as_of.isoformat(), "value": float(value), "principal": float(principal)}
