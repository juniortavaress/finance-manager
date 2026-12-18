"""Como um ativo da carteira vira JSON (posicao, cotacao, renda fixa), usado pelas rotas de investimentos."""

from decimal import Decimal


from app.models import Asset
from app.services.market.crypto_service import COINGECKO_VS_CURRENCIES, resolve_symbol
from app.services.market.stock_service import YAHOO_CURRENCY_SUFFIX
from app.services.investments.portfolio_service import asset_position


def asset_to_dict(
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
    data["fixed_income_avg_rate_pct"] = fixed_income_avg_rate_pct(asset)
    return data


def fixed_income_avg_rate_pct(asset: Asset):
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
