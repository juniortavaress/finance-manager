"""Compras, vendas e resgates de ativos: valida o pedido, grava a operacao e o lancamento
na conta, e acerta os resgates de renda fixa. As rotas so chamam estas funcoes."""

import datetime as dt
from decimal import Decimal, ROUND_HALF_UP

from flask import g

from app.core.errors import ApiError
from app.core.extensions import db
from app.models import Account, Asset, AssetTransaction, InvestmentAccount, Transaction
from app.models.investment import FIXED_INCOME_TYPES
from app.services.accounts.finance_service import recalc_account_balance
from app.services.investments.fixed_income_service import redemption_quantity
from app.services.accounts.category_service import get_or_create_transfer_category
from app.services.investments.corporate_events_service import UNIT_PRICE_PLACES, resolve_market_events_for_account
from app.services.investments.fixed_income_value_service import (
    UNIT_QUANTITY_EPSILON,
    fixed_income_ledger,
    fixed_income_ordered_txs,
    is_value_based,
)
from app.services.investments.portfolio_service import asset_position


# --- Renda fixa "por valor" -------------------------------------------------
# Pre-fixado e pos-fixado CDI/Selic sao lancados so' por valor (aporte e
# resgate); ver fixed_income_service para o calculo do resgate proporcional.

CURRENCY_SYMBOLS = {"BRL": "R$", "USD": "US$", "EUR": "€"}
PARTIAL_REDEMPTION_MARKER = UNIT_QUANTITY_EPSILON
FULL_REDEMPTION_MARKER = Decimal("1000000000")


def format_money(value, currency):
    text = f"{Decimal(value):,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return f"{CURRENCY_SYMBOLS.get(currency, currency)} {text}"


def value_based_amount(data):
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


def value_based_quantity_and_price(kind, data):
    """(quantidade, preco unitario) gravados para uma operacao por valor.
    Aporte: 1 unidade pelo valor. Resgate: valores provisorios, trocados por
    sync_fixed_income_redemptions pela quantidade derivada da fracao
    resgatada (`redeem_all` marca o resgate da posicao inteira)."""
    amount = value_based_amount(data)
    if kind == "buy":
        return Decimal("1"), amount
    return (FULL_REDEMPTION_MARKER if data.get("redeem_all") else PARTIAL_REDEMPTION_MARKER), amount


def sync_fixed_income_redemptions(asset):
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
                    f"O resgate de {format_money(result.amount, currency)} em {tx.date:%d/%m/%Y} é maior que o "
                    f"saldo estimado da posição nessa data ({format_money(result.value_before, currency)})"
                )
            db.session.rollback()
            raise ApiError(message, 400)

        sold = redemption_quantity(open_quantity, result)
        tx.quantity = sold
        tx.unit_price = (result.amount / sold).quantize(UNIT_PRICE_PLACES, rounding=ROUND_HALF_UP)
        open_quantity -= sold

    db.session.flush()



def parse_fixed_income_fields(data, required):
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




def create_asset_transaction(asset, kind, data):
    value_based = is_value_based(asset)
    date_raw = data.get("date")
    quantity = data.get("quantity")
    unit_price = data.get("unit_price")
    if value_based:
        quantity, unit_price = value_based_quantity_and_price(kind, data)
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
        sync_fixed_income_redemptions(asset)

    recalc_account_balance(account)
    db.session.commit()
    return asset_tx




def owned_asset_transaction(asset_transaction_id):
    return (
        AssetTransaction.query.join(Asset, Asset.id == AssetTransaction.asset_id)
        .join(InvestmentAccount, InvestmentAccount.id == Asset.investment_account_id)
        .join(Account, Account.id == InvestmentAccount.account_id)
        .filter(AssetTransaction.id == asset_transaction_id, Account.user_id == g.current_user.id)
        .first()
    )
