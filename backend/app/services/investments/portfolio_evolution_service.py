"""Evolucao mensal de um ativo e lucro da carteira mes a mes (com cache por
impressao digital dos dados de entrada)."""

import datetime as dt
from collections import namedtuple
from decimal import Decimal

from sqlalchemy.orm import selectinload

from app.core.extensions import commit_if_dirty, db
from app.models import Account, Asset, CryptoPrice, Transaction
from app.services.accounts.finance_service import add_months
from app.services.market.crypto_service import (
    COINGECKO_VS_CURRENCIES,
    get_price_on_or_before as get_crypto_price_on_or_before,
    resolve_symbol,
)
from app.services.core.computed_cache_service import fingerprint_of
from app.services.market.economic_index_service import get_daily_rates, monthly_returns_pct
from app.services.market.quotes_service import convert_to_brl, get_brl_rates
from app.services.market.stock_service import YAHOO_CURRENCY_SUFFIX
from app.services.market.stock_service import get_monthly_prices_bulk as get_stock_monthly_prices_bulk
from app.services.market.stock_service import get_price_on_or_before as get_stock_price_on_or_before


from app.services.investments.corporate_events_service import (
    effective_transactions,
    resolve_market_events_for_assets,
)
from app.services.investments.fixed_income_value_service import (
    fixed_income_month_value,
)
from app.services.investments.portfolio_service import (
    apply_cached_crypto_prices,
    apply_cached_stock_prices,
    asset_position,
)


def first_of_month(d: dt.date) -> dt.date:
    return d.replace(day=1)


def _crypto_monthly_prices(assets, months, earliest_date, currency_by_ia_id):
    """Preco de fechamento (na moeda da conta de cada ativo) por ativo cripto
    reconhecido, um valor por mes em `months` (usa o ultimo preco diario
    disponivel ate o fim do mes), lido da tabela crypto_prices (populada pelo
    script local de backfill via Binance + preenchimento incremental via
    CoinGecko em _refresh_crypto_prices). Ativos sem simbolo/moeda suportados
    ou sem historico na tabela simplesmente nao entram no dict retornado -
    quem chama cai de volta no current_unit_price."""
    if not months or earliest_date is None:
        return {}

    assets_by_key = {}
    for asset in assets:
        if asset.type != "cripto":
            continue
        currency = currency_by_ia_id.get(asset.investment_account_id)
        symbol = resolve_symbol(asset.code)
        if symbol and currency:
            assets_by_key.setdefault((symbol, currency), []).append(asset)
    if not assets_by_key:
        return {}

    # UMA UNICA query com IN (symbols/currencies), em vez de uma query por
    # simbolo distinto - com dezenas de criptos essa era uma fonte grande de
    # latencia (uma ida ao banco por simbolo, sequencial).
    symbols = {s for s, _ in assets_by_key}
    currencies = {c for _, c in assets_by_key}
    rows = (
        CryptoPrice.query.filter(
            CryptoPrice.symbol.in_(symbols),
            CryptoPrice.currency.in_(currencies),
            CryptoPrice.date >= earliest_date,
        )
        .order_by(CryptoPrice.symbol, CryptoPrice.currency, CryptoPrice.date)
        .all()
    )
    daily_prices_by_key = {}
    for row in rows:
        daily_prices_by_key.setdefault((row.symbol, row.currency), []).append((row.date, row.price))

    result = {}
    for (symbol, currency), assets_for_id in assets_by_key.items():
        daily_prices = daily_prices_by_key.get((symbol, currency))
        if not daily_prices:
            continue

        monthly = {}
        price_idx = 0
        last_price = None
        for month_start in months:
            month_end = add_months(month_start, 1)
            while price_idx < len(daily_prices) and daily_prices[price_idx][0] < month_end:
                last_price = daily_prices[price_idx][1]
                price_idx += 1
            if last_price is not None:
                monthly[month_start] = last_price

        for asset in assets_for_id:
            result[asset.id] = monthly

    return result


def _stock_monthly_prices(assets, months, earliest_date, currency_by_ia_id):
    """Equivalente a _crypto_monthly_prices, para ativos do tipo 'acoes'/
    'fii', lendo o historico diario cacheado em `stock_prices` (populado via
    Yahoo Finance pela rotina de warm-up). Ativos sem codigo/moeda suportada
    ou sem historico cacheado simplesmente nao entram no dict retornado -
    quem chama cai de volta no current_unit_price."""
    if not months or earliest_date is None:
        return {}

    assets_by_key = {}
    for asset in assets:
        if asset.type not in ("acoes", "fii"):
            continue
        currency = currency_by_ia_id.get(asset.investment_account_id)
        if asset.code and currency in YAHOO_CURRENCY_SUFFIX:
            assets_by_key.setdefault((asset.code.strip().upper(), currency), []).append(asset)
    if not assets_by_key:
        return {}

    # UMA UNICA query com IN (symbols/currencies) via get_stock_monthly_prices_bulk,
    # em vez de uma query por simbolo distinto - com dezenas de acoes/FIIs
    # essa era a maior fonte de latencia da rota (uma ida ao banco por
    # simbolo, sequencial - ver conversa que motivou o batching).
    monthly_by_key = get_stock_monthly_prices_bulk(list(assets_by_key.keys()), months, earliest_date)

    result = {}
    for key, assets_for_id in assets_by_key.items():
        monthly = monthly_by_key.get(key)
        if not monthly:
            continue
        for asset in assets_for_id:
            result[asset.id] = monthly

    return result


def price_on_or_before(asset, currency, date):
    """Preco cacheado (cripto ou acoes/FII) na data exata ou antes dela,
    usado so' pelo primeiro ponto do grafico de um ativo individual (ver
    exact_first_day em compute_asset_evolution). Retorna None se o tipo nao
    tiver preco historico cacheado (renda fixa/fundos/outro) ou o cache
    ainda nao cobrir essa data."""
    if asset.type == "cripto":
        symbol = resolve_symbol(asset.code)
        if symbol and currency in COINGECKO_VS_CURRENCIES:
            return get_crypto_price_on_or_before(symbol, currency, date)
    elif asset.type in ("acoes", "fii") and asset.code and currency in YAHOO_CURRENCY_SUFFIX:
        return get_stock_price_on_or_before(asset.code.strip().upper(), currency, date)
    return None


def compute_asset_evolution(
    assets,
    months,
    today,
    current_amount_by_asset_id,
    fx_rates,
    bank_filter,
    accounts_by_ia_id,
    exact_first_day=False,
    splits_by_asset_id=None,
    merges_by_target_asset_id=None,
    merge_cutoff_by_asset_id=None,
):
    """Serie mensal {year, month, invested, current} para o conjunto de
    `assets` informado (pode ser um unico ativo ou o portfolio inteiro).
    Nao inclui net_flow - isso e' um conceito de conta/portfolio (aporte
    externo via transferencia), sem correspondente por ativo individual.
    Fatorado de investments_summary para ser reutilizado pelo endpoint de
    evolucao de um ativo individual (GET /investments/assets/<id>/evolution).

    exact_first_day: quando True (so' usado pelo grafico de um ativo
    individual, nunca pelo portfolio), o primeiro ponto da serie usa o preco
    cacheado no dia exato da primeira compra daquele ativo em vez do
    fechamento de fim de mes - evita "atual" aparecer abaixo de "investido"
    logo no primeiro ponto so' por causa da variacao do resto do mes.

    splits_by_asset_id/merges_by_target_asset_id/merge_cutoff_by_asset_id (ver
    resolve_market_events_for_assets): a origem de uma fusao tem, via
    effective_transactions, apenas as transacoes ANTERIORES a data do
    evento removidas (ja incorporadas ao destino) - transacoes a partir da
    data do evento continuam contando como posicao propria dela normalmente,
    sem duplicar nada (o que foi incorporado ao destino nunca aparece aqui de
    novo)."""
    splits_by_asset_id = splits_by_asset_id or {}
    merges_by_target_asset_id = merges_by_target_asset_id or {}
    merge_cutoff_by_asset_id = merge_cutoff_by_asset_id or {}

    last = first_of_month(today)
    earliest = months[0] if months else today
    first_month = months[0] if months else None

    currency_by_ia_id = {k: v.currency for k, v in accounts_by_ia_id.items()}
    monthly_price_by_asset_id = _crypto_monthly_prices(assets, months, earliest, currency_by_ia_id)
    monthly_price_by_asset_id.update(_stock_monthly_prices(assets, months, earliest, currency_by_ia_id))
    # Indexadores CDI/Selic buscados uma unica vez por ativo pos-fixado
    # (cobrindo toda a janela do grafico), em vez de uma vez por mes -
    # get_daily_rates() bate no banco a cada chamada (nunca no BCB - so' le o
    # cache), entao chamar dentro do loop de meses seria mais lento a toa.
    daily_rates_by_asset_id = {}
    for asset in assets:
        if (
            asset.type == "renda_fixa"
            and asset.fixed_income_type == "pos_fixado"
            and asset.fixed_income_indexer
            and asset.asset_transactions
        ):
            earliest_purchase = min(tx.date for tx in asset.asset_transactions)
            daily_rates_by_asset_id[asset.id] = get_daily_rates(asset.fixed_income_indexer, earliest_purchase, today)

    # Estado incremental por asset (quantidade/custo/preco medio acumulados
    # ate o cursor atual). Como effective_txs ja vem ordenado por data, cada
    # asset avanca pelas suas transacoes uma unica vez ao longo dos meses, em
    # vez de reprocessar o historico inteiro em cada iteracao (O(ativos x
    # transacoes) no total, em vez de O(meses x ativos x transacoes)).
    effective_txs_by_asset_id = {
        asset.id: effective_transactions(asset, splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id)
        for asset in assets
    }
    asset_state = {
        asset.id: {"quantity": Decimal("0"), "cost_basis": Decimal("0"), "avg_price": Decimal("0"), "tx_idx": 0}
        for asset in assets
    }

    evolution = []
    for month_start in months:
        month_end = add_months(month_start, 1)
        is_current_month = month_start == last
        invested_total = Decimal("0")
        current_total = Decimal("0")
        for asset in assets:
            state = asset_state[asset.id]
            txs = effective_txs_by_asset_id[asset.id]
            idx = state["tx_idx"]
            quantity = state["quantity"]
            cost_basis = state["cost_basis"]
            avg_price = state["avg_price"]
            while idx < len(txs) and txs[idx].date < month_end:
                tx = txs[idx]
                if tx.type == "buy":
                    cost_basis += tx.quantity * tx.unit_price
                    quantity += tx.quantity
                    avg_price = (cost_basis / quantity) if quantity > 0 else Decimal("0")
                else:
                    cost_basis -= tx.quantity * avg_price
                    quantity -= tx.quantity
                idx += 1
            state["tx_idx"] = idx
            state["quantity"] = quantity
            state["cost_basis"] = cost_basis
            state["avg_price"] = avg_price

            asset_currency = accounts_by_ia_id[asset.investment_account_id].currency
            # Sem cotacao historica, usa a taxa atual pra converter todo o
            # historico do ativo estrangeiro - aproximacao, nao afeta ativos em BRL.
            fx_factor = (
                Decimal(str((fx_rates or {}).get(asset_currency, 1)))
                if not bank_filter and asset_currency != "BRL"
                else Decimal("1")
            )

            invested_total += cost_basis * fx_factor
            if is_current_month:
                # No mes atual, usa exatamente o mesmo valor projetado do card
                # "Valor atual" (asset_position, com juros compostos para
                # pre-fixado) em vez de recalcular cru - garante que o ultimo
                # ponto do grafico bata com o card. current_amount_by_asset_id
                # ja vem convertido para BRL quando aplicavel.
                current_value = current_amount_by_asset_id.get(str(asset.id))
                current_total += Decimal(str(current_value)) if current_value is not None else cost_basis * fx_factor
            else:
                month_end_cutoff = min(month_end - dt.timedelta(days=1), today)
                projected = fixed_income_month_value(asset, month_end_cutoff, daily_rates_by_asset_id.get(asset.id))
                exact_day_price = None
                if exact_first_day and month_start == first_month and txs:
                    exact_day_price = price_on_or_before(asset, currency_by_ia_id.get(asset.investment_account_id), txs[0].date)
                month_price = exact_day_price if exact_day_price is not None else monthly_price_by_asset_id.get(asset.id, {}).get(month_start)
                if projected is not None:
                    current_total += projected * fx_factor
                elif month_price is not None:
                    current_total += quantity * month_price * fx_factor
                elif asset.current_unit_price is not None:
                    current_total += quantity * asset.current_unit_price * fx_factor
                else:
                    current_total += cost_basis * fx_factor

        evolution.append(
            {
                "year": month_start.year,
                "month": month_start.month,
                "invested": float(invested_total),
                "current": float(current_total),
            }
        )
    return evolution


PROFIT_EVOLUTION_CACHE_VERSION = "v3"


def profit_evolution_fingerprint(inv_accounts):
    """Impressao digital dos dados que alimentam a serie de lucro: contagem e
    ultima alteracao de cada tabela envolvida (uma query so'), mais o dia
    atual (o ultimo ponto da serie depende de hoje)."""
    account_ids = [ia.account_id for ia in inv_accounts]
    inv_account_ids = [ia.id for ia in inv_accounts]
    row = db.session.execute(
        db.text(
            """
            SELECT
              (SELECT count(*) || ':' || coalesce(max(updated_at)::text, '') FROM assets
                 WHERE investment_account_id = ANY(:inv_ids)),
              (SELECT count(*) || ':' || coalesce(max(t.updated_at)::text, '') FROM asset_transactions t
                 JOIN assets a ON a.id = t.asset_id WHERE a.investment_account_id = ANY(:inv_ids)),
              (SELECT count(*) || ':' || coalesce(max(updated_at)::text, '') || ':' || coalesce(sum(amount)::text, '')
                 FROM transactions WHERE account_id = ANY(:acc_ids)),
              (SELECT count(*) || ':' || coalesce(max(updated_at)::text, '') || ':' || coalesce(sum(opening_balance)::text, '')
                 FROM accounts WHERE id = ANY(:acc_ids)),
              (SELECT count(*) || ':' || coalesce(max(updated_at)::text, '') FROM market_corporate_events),
              (SELECT count(*) || ':' || coalesce(sum(price)::text, '') FROM stock_price_monthly),
              (SELECT count(*) || ':' || coalesce(max(updated_at)::text, '') FROM crypto_prices),
              (SELECT coalesce(string_agg(currency || rate::text, ',' ORDER BY currency), '') FROM fx_rates),
              (SELECT count(*) || ':' || coalesce(max(date)::text, '') FROM economic_index_rates)
            """
        ),
        {"inv_ids": inv_account_ids, "acc_ids": account_ids},
    ).one()
    return fingerprint_of(PROFIT_EVOLUTION_CACHE_VERSION, dt.date.today().isoformat(), tuple(row))


def build_profit_evolution(inv_accounts):
    inv_account_ids = [ia.id for ia in inv_accounts]
    account_ids = [ia.account_id for ia in inv_accounts]
    accounts_by_id = {a.id: a for a in Account.query.filter(Account.id.in_(account_ids)).all()}
    accounts_by_ia_id = {ia.id: accounts_by_id[ia.account_id] for ia in inv_accounts}

    fx_rates, _fx_updated_at = get_brl_rates()

    all_assets = (
        Asset.query.filter(Asset.investment_account_id.in_(inv_account_ids))
        .options(selectinload(Asset.asset_transactions))
        .all()
    )
    splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id = resolve_market_events_for_assets(
        all_assets
    )
    commit_if_dirty()

    currency_by_ia_id_all = {ia.id: accounts_by_ia_id[ia.id].currency for ia in inv_accounts}
    apply_cached_crypto_prices(all_assets, currency_by_ia_id_all)
    apply_cached_stock_prices(all_assets, currency_by_ia_id_all)

    today = dt.date.today()

    all_tx_dates = [tx.date for asset in all_assets for tx in asset.asset_transactions]
    # So' as colunas usadas (nao a entidade inteira): sao milhares de linhas.
    AccountTx = namedtuple("AccountTx", ["account_id", "date", "type", "amount", "is_transfer", "description", "exchange_rate"])
    account_txs = (
        [
            AccountTx(*row)
            for row in db.session.query(
                Transaction.account_id,
                Transaction.date,
                Transaction.type,
                Transaction.amount,
                Transaction.is_transfer,
                Transaction.description,
                Transaction.exchange_rate,
            )
            .filter(
                Transaction.account_id.in_(account_ids),
                Transaction.status == "confirmed",
                Transaction.payment_method != "credit",
            )
            .all()
        ]
        if account_ids
        else []
    )
    all_tx_dates += [tx.date for tx in account_txs]
    if not all_tx_dates:
        return {"evolution": []}

    earliest_date = min(all_tx_dates)
    cursor = first_of_month(earliest_date)
    last = first_of_month(today)
    months = []
    while cursor <= last:
        months.append(cursor)
        cursor = add_months(cursor, 1)

    current_amount_by_asset_id = {}
    for asset in all_assets:
        position = asset_position(
            asset, splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id, include_dividends=False
        )
        currency = currency_by_ia_id_all.get(asset.investment_account_id)
        current_value = position["current_amount"]
        if currency and currency != "BRL" and current_value is not None:
            current_value = float(convert_to_brl(Decimal(str(current_value)), currency, fx_rates))
        current_amount_by_asset_id[str(asset.id)] = current_value

    asset_evolution = compute_asset_evolution(
        all_assets,
        months,
        today,
        current_amount_by_asset_id,
        fx_rates=fx_rates,
        bank_filter=None,
        accounts_by_ia_id=accounts_by_ia_id,
        splits_by_asset_id=splits_by_asset_id,
        merges_by_target_asset_id=merges_by_target_asset_id,
        merge_cutoff_by_asset_id=merge_cutoff_by_asset_id,
    )

    # Reconstroi caixa (saldo da conta) e aporte acumulados mes a mes com a
    # mesma tecnica O(contas x transacoes) usada acima para cost_basis: cada
    # conta avanca pelas suas transacoes uma unica vez, na ordem, em vez de
    # somar do zero em cada mes.
    txs_by_account = {}
    for tx in account_txs:
        txs_by_account.setdefault(tx.account_id, []).append(tx)
    for txs in txs_by_account.values():
        txs.sort(key=lambda t: t.date)

    def _is_investment_transfer(tx):
        return (
            tx.is_transfer
            and not tx.description.startswith("Compra ")
            and not tx.description.startswith("Venda ")
            and not tx.description.startswith("Provento ")
        )

    state_by_account = {
        ia.account_id: {"cash": accounts_by_id[ia.account_id].opening_balance, "contributed": Decimal("0"), "idx": 0}
        for ia in inv_accounts
    }

    cash_by_month = []
    contributed_by_month = []
    for month_start in months:
        month_end = add_months(month_start, 1)
        month_cash_total = Decimal("0")
        month_contributed_total = Decimal("0")
        for ia in inv_accounts:
            account = accounts_by_id[ia.account_id]
            state = state_by_account[account.id]
            txs = txs_by_account.get(account.id, [])
            idx = state["idx"]
            cash = state["cash"]
            contributed = state["contributed"]
            while idx < len(txs) and txs[idx].date < month_end:
                tx = txs[idx]
                signed = tx.amount if tx.type == "income" else -tx.amount
                cash += signed
                if _is_investment_transfer(tx):
                    # Aporte em BRL pelo cambio gravado na propria transferencia (custo real
                    # de aquisicao da moeda) - mesmo criterio do card "investido" do resumo.
                    # exchange_rate = unidades da moeda por 1 BRL; sem ele, cambio atual.
                    if account.currency == "BRL":
                        contributed += signed
                    elif tx.exchange_rate:
                        contributed += signed / tx.exchange_rate
                    else:
                        contributed += signed * Decimal(str(fx_rates.get(account.currency, 1)))
                idx += 1
            state["idx"] = idx
            state["cash"] = cash
            state["contributed"] = contributed

            currency = account.currency
            fx_factor = (
                Decimal(str(fx_rates.get(currency, 1))) if currency != "BRL" else Decimal("1")
            )
            month_cash_total += max(cash, Decimal("0")) * fx_factor
            month_contributed_total += contributed  # ja em BRL
        cash_by_month.append(month_cash_total)
        contributed_by_month.append(month_contributed_total)

    cdi_by_month = monthly_returns_pct("CDI", months, today)

    evolution = []
    for i, month_start in enumerate(months):
        current = Decimal(str(asset_evolution[i]["current"]))
        cash = cash_by_month[i]
        contributed = contributed_by_month[i]
        evolution.append(
            {
                "year": month_start.year,
                "month": month_start.month,
                "current": float(current),
                "cash": float(cash),
                "contributed": float(contributed),
                "profit": float(current + cash - contributed),
                "cdi": cdi_by_month[i],
            }
        )

    return {"evolution": evolution}
