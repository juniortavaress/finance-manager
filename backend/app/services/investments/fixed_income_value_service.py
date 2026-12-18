"""Renda fixa: valor projetado (pre e pos-fixado), extrato de aportes e resgates
e lucro realizado. Ativos "por valor" sao lancados so por valor, sem cotas."""

import datetime as dt
from decimal import Decimal, ROUND_HALF_UP


from app.models import Asset, AssetTransaction
from app.services.market.economic_index_service import INDEXER_SGS_CODES, get_daily_rates
from app.services.investments.fixed_income_service import (
    FixedIncomeEvent,
    make_value_fn,
    pos_fixado_current_value,
    pre_fixado_current_value,
    replay_events,
)





def _lot_rate_pct(asset: Asset, tx):
    """Taxa contratada de um lote (compra) especifico: usa a taxa gravada na
    propria transacao (cada compra trava a taxa de mercado do dia) e cai para
    a taxa do ativo so' como fallback de transacoes antigas, de antes desta
    coluna existir na compra."""
    return tx.fixed_income_rate_pct if tx.fixed_income_rate_pct is not None else asset.fixed_income_rate_pct


def pre_fixado_projected_value(asset: Asset, as_of: dt.date):
    """Valor atual (ou projetado para um `as_of` passado, ex: um mes do
    grafico de evolucao) de um ativo pre-fixado: cada compra rende juros
    compostos (dias uteis/252), na taxa contratada naquela propria compra,
    desde sua propria data ate `as_of` (ou o vencimento, o que vier primeiro -
    o titulo "congela" apos vencer). Ignora transacoes posteriores a `as_of`
    (necessario para reconstruir um ponto passado do grafico). Vendas
    reduzem a base restante proporcionalmente (mesmo metodo de custo medio
    usado em asset_position, sem FIFO/LIFO)."""
    if asset.maturity_date is None:
        return None

    cutoff = min(as_of, asset.maturity_date)
    quantity = Decimal("0")
    projected_value = Decimal("0")

    for tx in asset.asset_transactions:
        if tx.date > as_of:
            break
        if tx.type == "buy":
            rate_pct = _lot_rate_pct(asset, tx)
            if rate_pct is None:
                continue
            lot_invested = tx.quantity * tx.unit_price + tx.fee_amount
            lot_value = pre_fixado_current_value(lot_invested, rate_pct, tx.date, cutoff)
            quantity += tx.quantity
            projected_value += lot_value
        else:
            if quantity > 0:
                ratio = tx.quantity / quantity
                projected_value -= projected_value * ratio
            quantity -= tx.quantity

    return projected_value if quantity > 0 else Decimal("0")


def pos_fixado_projected_value(asset: Asset, as_of: dt.date, daily_rates=None):
    """Valor atual (ou projetado para um `as_of` passado, ex: um mes do
    grafico de evolucao) de um ativo pos-fixado (ex: 110% do CDI): cada
    compra rende juros compostos diarios do indexador desde sua propria data
    ate `as_of` (ou o vencimento, o que vier primeiro). Ignora transacoes
    posteriores a `as_of`. Mesma logica de custo medio de
    pre_fixado_projected_value para vendas parciais.
    `daily_rates` pode ser passado pronto (ja buscado por quem chama, ex: o
    grafico de evolucao reaproveitando uma unica busca pra varios meses) -
    por padrao le do cache via get_daily_rates (nunca bate no BCB)."""
    if asset.fixed_income_indexer is None:
        return None
    if not asset.asset_transactions:
        return None

    cutoff = min(as_of, asset.maturity_date) if asset.maturity_date else as_of
    if daily_rates is None:
        earliest_purchase = min(tx.date for tx in asset.asset_transactions)
        daily_rates = get_daily_rates(asset.fixed_income_indexer, earliest_purchase, cutoff)
    if not daily_rates:
        return None

    quantity = Decimal("0")
    projected_value = Decimal("0")

    for tx in asset.asset_transactions:
        if tx.date > as_of:
            break
        if tx.type == "buy":
            rate_pct = _lot_rate_pct(asset, tx)
            if rate_pct is None:
                continue
            lot_invested = tx.quantity * tx.unit_price + tx.fee_amount
            lot_value = pos_fixado_current_value(lot_invested, rate_pct, daily_rates, tx.date, cutoff)
            quantity += tx.quantity
            projected_value += lot_value
        else:
            if quantity > 0:
                ratio = tx.quantity / quantity
                projected_value -= projected_value * ratio
            quantity -= tx.quantity

    return projected_value if quantity > 0 else Decimal("0")


def fixed_income_month_value(asset: Asset, as_of: dt.date, daily_rates):
    """Valor projetado (juros compostos reais, nao preco unitario achatado)
    de um ativo pre-fixado ou pos-fixado CDI/Selic num mes passado do grafico
    de evolucao. `daily_rates` e' a serie do indexador ja buscada para o
    ativo (None se nao aplicavel/nao pos-fixado). Retorna None para IPCA+ e
    qualquer outro caso sem calculo automatico confiavel - quem chama cai de
    volta no preco unitario atual (ver asset_position para o motivo do
    IPCA+ nao ter calculo automatico: marcacao a mercado, nao "na curva")."""
    if asset.type != "renda_fixa":
        return None
    if asset.fixed_income_type == "pre_fixado":
        return pre_fixado_projected_value(asset, as_of)
    if asset.fixed_income_type == "pos_fixado" and daily_rates is not None:
        return pos_fixado_projected_value(asset, as_of, daily_rates=daily_rates)
    return None


# Quantidades provisorias de um resgate recem-lancado, antes de
# sync_fixed_income_redemptions (asset_operations_service) derivar a quantidade real: o minimo
# representavel (resgate parcial) ou um valor acima de qualquer posicao
# (resgate total). Numeric(18, 8) em asset_transactions.quantity.
UNIT_QUANTITY_EPSILON = Decimal("0.00000001")


def is_value_based(asset: Asset) -> bool:
    """True quando o ativo e' lancado por valor (sem quantidade/preco
    unitario): so' os titulos cujo valor atual o app calcula sozinho."""
    if asset.type != "renda_fixa":
        return False
    if asset.fixed_income_type == "pre_fixado":
        return asset.maturity_date is not None
    if asset.fixed_income_type == "pos_fixado":
        return (asset.fixed_income_indexer or "").strip().upper() in INDEXER_SGS_CODES
    return False


def money_float(value):
    return float(Decimal(value).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def fixed_income_ordered_txs(asset, fresh=False):
    """Operacoes do ativo em ordem cronologica (aportes antes de resgates no
    mesmo dia). `fresh` le do banco (inclui o que acabou de ser flushado)."""
    if fresh:
        txs = AssetTransaction.query.filter(AssetTransaction.asset_id == asset.id).all()
    else:
        txs = list(asset.asset_transactions)
    return sorted(
        txs, key=lambda tx: (tx.date, 0 if tx.type == "buy" else 1, tx.created_at.timestamp() if tx.created_at else 0)
    )


def fixed_income_ledger(asset, txs, as_of=None):
    """Reproduz as operacoes `txs` (ja ordenadas) do ativo por valor.
    Retorna (value_fn, lotes restantes, resultado de cada resgate)."""
    events = []
    open_quantity = Decimal("0")
    for tx in txs:
        if tx.type == "buy":
            events.append(
                FixedIncomeEvent(tx.id, "buy", tx.date, tx.quantity * tx.unit_price + tx.fee_amount, _lot_rate_pct(asset, tx))
            )
            open_quantity += tx.quantity
        else:
            # Um resgate que zera a quantidade em aberto e' o resgate total
            # (marca gravada pelo proprio app, e tambem a unica forma de
            # reconhecer os resgates totais antigos feitos pela tela de venda).
            full = tx.quantity >= open_quantity - UNIT_QUANTITY_EPSILON
            events.append(FixedIncomeEvent(tx.id, "sell", tx.date, tx.total_amount + tx.fee_amount, None, full))
            open_quantity -= min(tx.quantity, open_quantity)

    daily_rates = None
    if asset.fixed_income_type == "pos_fixado" and txs:
        end = max(dt.date.today(), as_of) if as_of else dt.date.today()
        daily_rates = get_daily_rates(asset.fixed_income_indexer, min(tx.date for tx in txs), end)

    value_fn = make_value_fn(asset.fixed_income_type, daily_rates, asset.maturity_date)
    lots, results = replay_events(events, value_fn, as_of=as_of)
    return value_fn, lots, results


def fixed_income_realized(asset):
    """{id da operacao de resgate: lucro realizado} de um ativo por valor.
    principal = custo da parte resgatada; lucro bruto = valor resgatado -
    principal; lucro liquido desconta o imposto/taxa retido no resgate."""
    txs = fixed_income_ordered_txs(asset)
    _, _, results = fixed_income_ledger(asset, txs)
    fee_by_key = {tx.id: tx.fee_amount for tx in txs if tx.type == "sell"}
    return {
        result.key: {
            "principal": money_float(result.principal_out),
            "gross_profit": money_float(result.yield_out),
            "net_profit": money_float(result.yield_out - fee_by_key[result.key]),
            "full": result.full,
        }
        for result in results
    }
