"""Rotas dos ativos da carteira: listar, criar, editar, excluir e atualizar cotacoes."""

from decimal import Decimal

from flask import g, request
from sqlalchemy.orm import selectinload

from app.core.auth_decorator import login_required
from app.core.errors import ApiError
from app.core.extensions import commit_if_dirty, db
from app.models import Account, Asset, AssetTransaction, InvestmentAccount
from app.models.investment import ASSET_TYPES
from app.services.market.crypto_service import COINGECKO_VS_CURRENCIES, SUPPORTED_CRYPTOCURRENCIES, resolve_symbol
from app.services.market.market_data_service import trigger_refresh_for_current_user
from app.services.investments.corporate_events_service import resolve_market_events_for_assets
from app.services.investments.portfolio_service import (
    apply_cached_crypto_prices,
    apply_cached_stock_prices,
    owned_asset,
    owned_investment_accounts,
    settle_all_matured_fixed_income,
)
from app.services.investments.asset_view_service import asset_to_dict
from app.services.investments.asset_operations_service import parse_fixed_income_fields
from app.routes.investments import investments_bp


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
        data = asset_to_dict(asset, splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id)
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

    fixed_income_fields = parse_fixed_income_fields(data, required=asset_type == "renda_fixa")

    asset = Asset(investment_account_id=ia.id, type=asset_type, code=code, name=name, **fixed_income_fields)
    db.session.add(asset)
    db.session.commit()
    return {"asset": asset_to_dict(asset)}, 201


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

    for field, value in parse_fixed_income_fields(data, required=False).items():
        setattr(asset, field, value)

    db.session.commit()
    return {"asset": asset_to_dict(asset)}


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
