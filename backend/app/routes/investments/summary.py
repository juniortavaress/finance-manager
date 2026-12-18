"""Rotas de resumo da carteira: totais, evolucao de um ativo e lucro mes a mes."""

import datetime as dt
from decimal import Decimal

from flask import g, request
from sqlalchemy.orm import selectinload

from app.core.auth_decorator import login_required
from app.core.errors import ApiError
from app.core.extensions import commit_if_dirty, db
from app.models import Account, Asset, Bank, Transaction
from app.services.accounts.finance_service import add_months
from app.services.core.computed_cache_service import get_or_compute
from app.services.market.quotes_service import convert_to_brl, get_brl_rates
from app.services.investments.corporate_events_service import effective_transactions, resolve_market_events_for_assets
from app.services.investments.portfolio_evolution_service import (
    build_profit_evolution,
    compute_asset_evolution,
    first_of_month,
    profit_evolution_fingerprint,
)
from app.services.investments.portfolio_service import (
    apply_cached_crypto_prices,
    apply_cached_stock_prices,
    asset_position,
    owned_asset,
    owned_investment_accounts,
    settle_all_matured_fixed_income,
)
from app.routes.investments import investments_bp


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
