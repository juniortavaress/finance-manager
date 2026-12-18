"""Rotas das operacoes (compra, venda, resgate): listar, lancar, editar e excluir."""

import datetime as dt
from decimal import Decimal, ROUND_HALF_UP

from flask import g, request
from sqlalchemy.orm import selectinload

from app.core.auth_decorator import login_required
from app.core.errors import ApiError
from app.core.extensions import commit_if_dirty, db
from app.models import Account, Asset, AssetTransaction, InvestmentAccount, Transaction
from app.services.accounts.finance_service import recalc_account_balance
from app.services.investments.fixed_income_service import position_snapshot
from app.services.investments.corporate_events_service import (
    effective_transactions,
    merge_into_single_lot,
    resolve_market_events_for_account,
    resolve_market_events_for_assets,
)
from app.services.investments.fixed_income_value_service import (
    fixed_income_ledger,
    fixed_income_ordered_txs,
    fixed_income_realized,
    is_value_based,
)
from app.services.investments.portfolio_service import owned_asset, units_realized
from app.services.investments.asset_view_service import asset_to_dict
from app.services.investments.asset_operations_service import (
    value_based_quantity_and_price,
    sync_fixed_income_redemptions,
    create_asset_transaction,
    owned_asset_transaction,
)
from app.routes.investments import investments_bp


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




@investments_bp.post("/assets/<uuid:asset_id>/buy")
@login_required
def buy_asset(asset_id):
    asset = owned_asset(asset_id, g.current_user.id)
    if asset is None:
        raise ApiError("Ativo não encontrado", 404)

    data = request.get_json(silent=True) or {}
    asset_tx = create_asset_transaction(asset, "buy", data)
    return {"asset_transaction": asset_tx.to_dict(), "asset": asset_to_dict(asset)}, 201


@investments_bp.post("/assets/<uuid:asset_id>/sell")
@login_required
def sell_asset(asset_id):
    asset = owned_asset(asset_id, g.current_user.id)
    if asset is None:
        raise ApiError("Ativo não encontrado", 404)

    data = request.get_json(silent=True) or {}
    asset_tx = create_asset_transaction(asset, "sell", data)
    return {"asset_transaction": asset_tx.to_dict(), "asset": asset_to_dict(asset)}, 201




@investments_bp.patch("/asset-transactions/<uuid:asset_transaction_id>")
@login_required
def update_asset_transaction(asset_transaction_id):
    asset_tx = owned_asset_transaction(asset_transaction_id)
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
        quantity, unit_price = value_based_quantity_and_price(asset_tx.type, data)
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
        sync_fixed_income_redemptions(asset)
    recalc_account_balance(account)
    db.session.commit()
    return {"asset_transaction": asset_tx.to_dict(), "asset": asset_to_dict(asset)}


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
        sync_fixed_income_redemptions(asset)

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
