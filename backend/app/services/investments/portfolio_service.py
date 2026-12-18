"""Carteira de investimentos: posicao de cada ativo, resumo dos ja vendidos,
vencimento automatico da renda fixa e cotacoes em cache. Usado pelas rotas
de investimentos, dividendos e relatorios."""

import datetime as dt
from decimal import Decimal, ROUND_HALF_UP

from sqlalchemy.orm import selectinload
from sqlalchemy.orm.attributes import set_committed_value

from app.core.extensions import commit_if_dirty, db
from app.models import Account, Asset, AssetTransaction, InvestmentAccount, Transaction
from app.services.accounts.finance_service import recalc_account_balance
from app.services.market.crypto_service import get_current_prices, resolve_symbol
from app.services.market.stock_service import YAHOO_CURRENCY_SUFFIX
from app.services.market.stock_service import get_current_prices as get_current_stock_prices
from app.services.accounts.category_service import get_or_create_transfer_category


from app.services.investments.corporate_events_service import (
    UNIT_PRICE_PLACES,
    effective_dividends,
    effective_transactions,
)
from app.services.investments.fixed_income_value_service import (
    fixed_income_realized,
    is_value_based,
    money_float,
    pos_fixado_projected_value,
    pre_fixado_projected_value,
)


def owned_investment_accounts(user_id):
    return (
        InvestmentAccount.query.join(Account, Account.id == InvestmentAccount.account_id)
        .filter(Account.user_id == user_id)
        .all()
    )


def owned_asset(asset_id, user_id):
    return (
        Asset.query.join(InvestmentAccount, InvestmentAccount.id == Asset.investment_account_id)
        .join(Account, Account.id == InvestmentAccount.account_id)
        .filter(Asset.id == asset_id, Account.user_id == user_id)
        .first()
    )


def _last_zeroed_date(txs):
    """Data da ULTIMA transacao (em `txs`, ja no historico efetivo) que
    zerou a posicao do ativo, se houver. Usada para cortar dividendos
    antigos de um ciclo anterior quando o usuario vendeu tudo e recomprou
    do zero mais tarde (ex: manteve o ticker guardado na carteira, mas o
    dividendo recebido no ciclo antigo nao deve contar no total do ciclo
    atual). Retorna None se a posicao nunca zerou (ou zerou e nunca foi
    recomprada, caso em que nao ha "ciclo atual" para isolar)."""
    quantity = Decimal("0")
    last_zeroed_date = None
    for tx in txs:
        if tx.type == "buy":
            quantity += tx.quantity
        else:
            quantity -= tx.quantity
            if quantity <= 0:
                last_zeroed_date = tx.date

    if last_zeroed_date is None:
        return None
    if not any(tx.date > last_zeroed_date for tx in txs):
        return None
    return last_zeroed_date


def _rebought_date(txs):
    """Data da recompra que abriu o ciclo atual: a primeira compra depois da
    ultima vez em que a posicao zerou. None se nunca zerou e voltou (zerar e
    recomprar no mesmo dia nao conta como interrupcao)."""
    quantity = Decimal("0")
    zeroed_on = None
    rebought_on = None
    for tx in txs:
        if tx.type == "buy":
            if zeroed_on is not None and tx.date > zeroed_on:
                rebought_on = tx.date
            zeroed_on = None
            quantity += tx.quantity
        else:
            quantity -= tx.quantity
            if quantity <= 0:
                zeroed_on = tx.date
    return rebought_on


def asset_position(
    asset: Asset,
    splits_by_asset_id=None,
    merges_by_target_asset_id=None,
    merge_cutoff_by_asset_id=None,
    include_dividends=True,
):
    """Quantidade, custo total e preco medio a partir do historico de compras/vendas.
    Vendas reduzem a quantidade mas nao alteram o preco medio das compras restantes
    (metodo de custo medio, sem FIFO/LIFO). Rentabilidade e "total return":
    considera valorizacao do ativo + dividendos recebidos sobre o valor investido.

    splits_by_asset_id/merges_by_target_asset_id/merge_cutoff_by_asset_id (ver
    resolve_market_events_for_assets) ajustam o historico por eventos
    societarios de mercado (desdobramento/incorporacao) antes do calculo -
    todos default vazio, comportamento identico ao de antes da feature para
    quem nao chama com esses mapas."""
    splits_by_asset_id = splits_by_asset_id or {}
    merges_by_target_asset_id = merges_by_target_asset_id or {}
    merge_cutoff_by_asset_id = merge_cutoff_by_asset_id or {}

    quantity = Decimal("0")
    cost_basis = Decimal("0")
    avg_price = Decimal("0")

    # effective_transactions ja filtra as transacoes da origem de uma fusao
    # pela data de corte (so' conta o que foi negociado A PARTIR do evento,
    # ja que o que veio antes foi incorporado ao destino) - nao ha mais
    # necessidade de zerar a posicao aqui incondicionalmente.
    txs = effective_transactions(asset, splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id)
    for tx in txs:
        if tx.type == "buy":
            cost_basis += tx.quantity * tx.unit_price + tx.fee_amount
            quantity += tx.quantity
            avg_price = (cost_basis / quantity).quantize(UNIT_PRICE_PLACES) if quantity > 0 else Decimal("0")
        else:
            cost_basis -= tx.quantity * avg_price
            quantity -= tx.quantity

    if asset.type == "renda_fixa" and asset.fixed_income_type == "pre_fixado":
        current_value = pre_fixado_projected_value(asset, dt.date.today())
    elif asset.type == "renda_fixa" and asset.fixed_income_type == "pos_fixado":
        current_value = pos_fixado_projected_value(asset, dt.date.today())
        if current_value is None:
            current_value = (quantity * asset.current_unit_price) if asset.current_unit_price is not None else None
    else:
        current_value = (quantity * asset.current_unit_price) if asset.current_unit_price is not None else None
    # include_dividends=False: quem so' precisa de valor atual/custo (ex: serie de
    # lucro) nao carrega nem soma proventos.
    dividends_total = Decimal("0")
    if include_dividends:
        asset_dividends = effective_dividends(asset, merges_by_target_asset_id, merge_cutoff_by_asset_id)
        zeroed_cutoff = _last_zeroed_date(txs)
        if zeroed_cutoff is not None:
            asset_dividends = [(date, amount) for date, amount in asset_dividends if date > zeroed_cutoff]
        dividends_total = sum((amount for _, amount in asset_dividends), Decimal("0"))

    base_value = current_value if current_value is not None else cost_basis
    total_return_pct = (
        float(((base_value + dividends_total) / cost_basis - 1) * 100) if cost_basis > 0 else None
    )

    realized_profit = None
    if is_value_based(asset) and any(tx.type == "sell" for tx in asset.asset_transactions):
        realized_profit = sum(item["net_profit"] for item in fixed_income_realized(asset).values())

    rebought_on = _rebought_date(txs)

    closed = None
    if quantity <= 0 and any(tx.type == "sell" for tx in txs):
        closed = _closed_summary(
            asset, txs, dividends_total, splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id
        )

    return {
        "quantity": float(quantity),
        "avg_unit_price": float(avg_price),
        "rebought_on": rebought_on.isoformat() if rebought_on else None,
        "invested_amount": float(cost_basis.quantize(Decimal("0.01"))),
        "current_amount": float(current_value) if current_value is not None else None,
        "dividends_total": float(dividends_total),
        "total_return_pct": total_return_pct,
        "realized_profit": realized_profit,
        "closed": closed,
    }


def _closed_summary(asset, txs, dividends_total, splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id):
    """Resumo de um ativo ja todo vendido, somando a vida inteira dele: precos
    medios de compra e de venda, quanto saiu nas compras, quanto voltou nas vendas
    (liquido de taxas), lucro realizado (o mesmo das movimentacoes) e rentabilidade
    contando os dividendos."""
    value_based = is_value_based(asset)
    if value_based:
        # total_amount ja e o dinheiro que saiu/entrou na conta (com a taxa).
        raw = asset.asset_transactions
        bought = sum((t.total_amount for t in raw if t.type == "buy"), Decimal("0"))
        sold = sum((t.total_amount for t in raw if t.type == "sell"), Decimal("0"))
        realized = sum(item["net_profit"] for item in fixed_income_realized(asset).values())
        avg_buy = avg_sell = None
    else:
        buys = [t for t in txs if t.type == "buy"]
        sells = [t for t in txs if t.type == "sell"]
        bought = sum((t.quantity * t.unit_price + t.fee_amount for t in buys), Decimal("0"))
        sold = sum((t.quantity * t.unit_price - t.fee_amount for t in sells), Decimal("0"))
        bought_qty = sum((t.quantity for t in buys), Decimal("0"))
        sold_qty = sum((t.quantity for t in sells), Decimal("0"))
        realized = sum(
            item["net_profit"]
            for item in units_realized(asset, splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id).values()
        )
        avg_buy = float((bought / bought_qty).quantize(UNIT_PRICE_PLACES)) if bought_qty > 0 else None
        avg_sell = float((sum((t.quantity * t.unit_price for t in sells), Decimal("0")) / sold_qty).quantize(UNIT_PRICE_PLACES)) if sold_qty > 0 else None
    profit = Decimal(str(realized)) + dividends_total
    return {
        "avg_buy_price": avg_buy,
        "avg_sell_price": avg_sell,
        "bought_amount": money_float(bought),
        "sold_amount": money_float(sold),
        "realized_profit": float(realized),
        "dividends_total": float(dividends_total),
        "profit": money_float(profit),
        "return_pct": float(profit / bought * 100) if bought > 0 else None,
        "last_sale_date": max(t.date for t in txs if t.type == "sell").isoformat(),
    }


def quantity_as_of(
    asset: Asset, as_of: dt.date, splits_by_asset_id=None, merges_by_target_asset_id=None, merge_cutoff_by_asset_id=None
):
    """Quantidade em carteira ao fim de `as_of` (inclusive), com os mesmos
    ajustes de split/fusao de asset_position. Usada para materializar
    proventos recorrentes pela posicao que o ativo tinha NA DATA do
    pagamento, nao pela posicao de hoje."""
    quantity = Decimal("0")
    for tx in effective_transactions(
        asset, splits_by_asset_id or {}, merges_by_target_asset_id or {}, merge_cutoff_by_asset_id or {}
    ):
        if tx.date > as_of:
            break
        quantity += tx.quantity if tx.type == "buy" else -tx.quantity
    return max(quantity, Decimal("0"))


def units_realized(asset, splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id):
    """{id da operacao de venda: lucro realizado} de um ativo negociado por
    quantidade (acoes, FIIs, cripto, IPCA+...), pelo custo medio - o mesmo
    criterio da apuracao do IR. Usa o historico efetivo (desdobramentos e
    fusoes aplicados), entao uma venda depois de um split compara com o custo
    certo. Compras de um dia entram antes das vendas do mesmo dia."""
    txs = sorted(
        effective_transactions(asset, splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id),
        key=lambda tx: (tx.date, 0 if tx.type == "buy" else 1),
    )
    quantity = Decimal("0")
    cost = Decimal("0")
    result = {}
    for tx in txs:
        if tx.type == "buy":
            cost += tx.quantity * tx.unit_price + tx.fee_amount
            quantity += tx.quantity
            continue
        avg_price = cost / quantity if quantity > 0 else Decimal("0")
        sold_cost = min(tx.quantity, max(quantity, Decimal("0"))) * avg_price
        proceeds = tx.quantity * tx.unit_price
        cost -= sold_cost
        quantity -= tx.quantity
        if quantity <= 0:
            quantity, cost = Decimal("0"), Decimal("0")
        if tx.source_tx_id is not None:
            result[tx.source_tx_id] = {
                "principal": money_float(sold_cost),
                "gross_profit": money_float(proceeds - sold_cost),
                "net_profit": money_float(proceeds - tx.fee_amount - sold_cost),
                "full": quantity <= 0,
            }
    return result


def _settle_matured_fixed_income(asset: Asset, user_id):
    """Resgate automatico: quando um titulo pre-fixado ou pos-fixado passa do
    vencimento e ainda tem posicao em aberto, gera a venda pelo valor
    projetado na data de vencimento"""
    if asset.type != "renda_fixa" or asset.fixed_income_type not in ("pre_fixado", "pos_fixado"):
        return
    if asset.maturity_date is None:
        return
    if asset.maturity_date > dt.date.today():
        return

    position = asset_position(asset)
    quantity = Decimal(str(position["quantity"]))
    if quantity <= 0:
        return

    if asset.fixed_income_type == "pre_fixado":
        redemption_value = pre_fixado_projected_value(asset, asset.maturity_date)
    else:
        redemption_value = pos_fixado_projected_value(asset, asset.maturity_date)
    if redemption_value is None or redemption_value <= 0:
        return

    account = asset.investment_account.account
    category = get_or_create_transfer_category(user_id)
    label = asset.code or asset.name

    tx = Transaction(
        user_id=user_id,
        account_id=account.id,
        category_id=category.id,
        description=f"Venda {label}",
        amount=redemption_value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP),
        type="income",
        date=asset.maturity_date,
        payment_method="debit",
        status="confirmed",
        is_transfer=True,
    )
    db.session.add(tx)
    db.session.flush()

    asset_tx = AssetTransaction(
        asset_id=asset.id,
        transaction_id=tx.id,
        type="sell",
        date=asset.maturity_date,
        quantity=quantity,
        unit_price=(redemption_value / quantity).quantize(Decimal("0.000001"), rounding=ROUND_HALF_UP),
        total_amount=tx.amount,
        fee_amount=Decimal("0"),
        note_id="Resgate automático (vencimento)",
    )
    db.session.add(asset_tx)
    db.session.flush()

    recalc_account_balance(account)


def settle_all_matured_fixed_income(user_id):
    inv_account_ids = [ia.id for ia in owned_investment_accounts(user_id)]
    if not inv_account_ids:
        return
    assets = Asset.query.filter(
        Asset.investment_account_id.in_(inv_account_ids),
        Asset.type == "renda_fixa",
        Asset.fixed_income_type.in_(("pre_fixado", "pos_fixado")),
        Asset.maturity_date.isnot(None),
        Asset.maturity_date <= dt.date.today(),
    ).options(selectinload(Asset.asset_transactions)).all()
    for asset in assets:
        _settle_matured_fixed_income(asset, user_id)
    if assets:
        commit_if_dirty()


def apply_cached_crypto_prices(assets, currency_by_ia_id):
    """Aplica em memoria (sem commit) o preco atual cacheado em
    `crypto_prices` aos ativos cripto informados. So' le o cache - nunca bate
    na CoinGecko (isso e' feito pela rotina de warm-up em background, ver
    market_data_service.refresh_market_data_async). Best-effort: simbolo/
    moeda nao suportados ou cache ainda vazio mantem o preco existente, sem
    quebrar a listagem."""
    assets_by_key = {}
    for asset in assets:
        if asset.type != "cripto":
            continue
        currency = currency_by_ia_id.get(asset.investment_account_id)
        symbol = resolve_symbol(asset.code)
        if symbol and currency:
            assets_by_key.setdefault((symbol, currency), []).append(asset)
    if not assets_by_key:
        return

    prices = get_current_prices(assets_by_key.keys())
    for (symbol, currency), price in prices.items():
        for asset in assets_by_key[(symbol, currency)]:
            # So' em memoria: set_committed_value nao marca o ativo como
            # alterado (evita UPDATE assets a cada leitura).
            set_committed_value(asset, "current_unit_price", price)


def apply_cached_stock_prices(assets, currency_by_ia_id):
    """Aplica em memoria (sem commit) o preco atual cacheado em
    `stock_prices` aos ativos de acoes/FII informados. So' le o cache -
    nunca bate no Yahoo Finance (isso e' feito pela rotina de warm-up em
    background, ver market_data_service.refresh_market_data_async).
    Best-effort: moeda nao suportada ou cache ainda vazio mantem o preco
    existente, sem quebrar a listagem."""
    assets_by_key = {}
    for asset in assets:
        if asset.type not in ("acoes", "fii"):
            continue
        currency = currency_by_ia_id.get(asset.investment_account_id)
        if asset.code and currency in YAHOO_CURRENCY_SUFFIX:
            assets_by_key.setdefault((asset.code.strip().upper(), currency), []).append(asset)
    if not assets_by_key:
        return

    prices = get_current_stock_prices(assets_by_key.keys())
    for (symbol, currency), price in prices.items():
        for asset in assets_by_key[(symbol, currency)]:
            # So' em memoria: set_committed_value nao marca o ativo como
            # alterado (evita UPDATE assets a cada leitura).
            set_committed_value(asset, "current_unit_price", price)
