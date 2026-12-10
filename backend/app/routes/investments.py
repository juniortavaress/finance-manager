import datetime as dt
from collections import namedtuple
from decimal import Decimal, ROUND_HALF_UP

from flask import Blueprint, g, request
from sqlalchemy.orm import selectinload
from sqlalchemy.orm.attributes import set_committed_value

from app.auth_decorator import login_required
from app.errors import ApiError
from app.extensions import commit_if_dirty, db
from app.models import (
    Account,
    Asset,
    AssetTransaction,
    Bank,
    Category,
    CryptoPrice,
    InvestmentAccount,
    MarketCorporateEvent,
    Transaction,
)
from app.models.investment import ASSET_TYPES, FIXED_INCOME_TYPES
from app.services.finance_service import add_months, recalc_account_balance
from app.services.crypto_service import (
    COINGECKO_VS_CURRENCIES,
    SUPPORTED_CRYPTOCURRENCIES,
    get_current_prices,
    get_price_on_or_before as get_crypto_price_on_or_before,
    resolve_symbol,
)
from app.services.computed_cache_service import fingerprint_of, get_or_compute
from app.services.economic_index_service import INDEXER_SGS_CODES, get_daily_rates, monthly_returns_pct
from app.services.fixed_income_service import (
    FixedIncomeEvent,
    make_value_fn,
    pos_fixado_current_value,
    position_snapshot,
    pre_fixado_current_value,
    redemption_quantity,
    replay_events,
)
from app.services.market_data_service import trigger_refresh_for_current_user
from app.services.quotes_service import convert_to_brl, get_brl_rates
from app.services.stock_service import YAHOO_CURRENCY_SUFFIX
from app.services.stock_service import get_current_prices as get_current_stock_prices
from app.services.stock_service import get_monthly_prices_bulk as get_stock_monthly_prices_bulk
from app.services.stock_service import get_price_on_or_before as get_stock_price_on_or_before

investments_bp = Blueprint("investments", __name__)

TRANSFER_CATEGORY_NAME = "Transferência entre contas"


def _get_or_create_transfer_category(user_id):
    category = Category.query.filter_by(user_id=user_id, name=TRANSFER_CATEGORY_NAME, archived=True).first()
    if category is None:
        category = Category(
            user_id=user_id,
            name=TRANSFER_CATEGORY_NAME,
            icon="\U0001F501",
            color_hex="#8B9A97",
            kind="both",
            archived=True,
        )
        db.session.add(category)
        db.session.flush()
    return category


def _owned_investment_accounts():
    return (
        InvestmentAccount.query.join(Account, Account.id == InvestmentAccount.account_id)
        .filter(Account.user_id == g.current_user.id)
        .all()
    )


def _owned_asset(asset_id):
    return (
        Asset.query.join(InvestmentAccount, InvestmentAccount.id == Asset.investment_account_id)
        .join(Account, Account.id == InvestmentAccount.account_id)
        .filter(Asset.id == asset_id, Account.user_id == g.current_user.id)
        .first()
    )


CORPORATE_EVENT_ELIGIBLE_TYPES = ("acoes", "fii")

EffectiveTx = namedtuple(
    "EffectiveTx", ["type", "date", "quantity", "unit_price", "fee_amount", "fixed_income_rate_pct", "source_tx_id"]
)


def _resolve_market_events_for_account(investment_account_id):
    """Atalho de _resolve_market_events_for_assets para quando so' se precisa
    resolver eventos no escopo de UMA conta de investimento (ex: validar
    saldo/posicao ao comprar/vender um ativo especifico) - evita repetir a
    mesma query/selectinload em cada call site."""
    account_assets = (
        Asset.query.filter(Asset.investment_account_id == investment_account_id)
        .options(selectinload(Asset.asset_transactions), selectinload(Asset.dividends))
        .all()
    )
    result = _resolve_market_events_for_assets(account_assets)
    commit_if_dirty()
    return result


def _resolve_market_events_for_assets(assets):
    """Resolve os market_corporate_events (globais, por codigo) contra os
    Assets concretos do usuario atual, agrupando por conta de investimento -
    um mesmo codigo em duas corretoras diferentes e' resolvido de forma
    independente em cada uma. Retorna:
    - splits_by_asset_id: dict[asset_id -> list[MarketCorporateEvent]] (tipo split)
    - merges_by_target_asset_id: dict[asset_id -> list[(event, source_asset)]]
    - merge_cutoff_by_asset_id: dict[asset_id -> date] - a origem de uma fusao
      so' tem suas transacoes ANTERIORES a essa data incorporadas ao destino;
      a partir dela, o codigo pode voltar a ser negociado normalmente (ex:
      reaberto pela B3/corretora) e suas compras/vendas contam como posicao
      PROPRIA da origem, nao mais absorvida pelo destino. Se houver mais de
      um evento de merger para o mesmo source (nao deveria por validacao na
      criacao, mas defensivo), usa a data mais recente.
    Pode criar (e persistir via flush, sem commit) o Asset de destino de uma
    fusao quando o usuario ainda nao o possui na conta da origem."""
    splits_by_asset_id = {}
    merges_by_target_asset_id = {}
    merge_cutoff_by_asset_id = {}

    eligible = [a for a in assets if a.type in CORPORATE_EVENT_ELIGIBLE_TYPES]
    if not eligible:
        return splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id

    codes = {a.code.strip().upper() for a in eligible if a.code}
    if not codes:
        return splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id

    events = (
        MarketCorporateEvent.query.filter(
            db.or_(
                db.func.upper(MarketCorporateEvent.target_code).in_(codes),
                db.func.upper(MarketCorporateEvent.source_code).in_(codes),
            )
        )
        .order_by(MarketCorporateEvent.date)
        .all()
    )
    if not events:
        return splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id

    by_account = {}
    for a in eligible:
        if a.code:
            by_account.setdefault(a.investment_account_id, {}).setdefault(a.code.strip().upper(), []).append(a)

    for event in events:
        if event.type == "split":
            for account_assets in by_account.values():
                for asset in account_assets.get(event.target_code.strip().upper(), []):
                    splits_by_asset_id.setdefault(asset.id, []).append(event)
        else:
            for investment_account_id, account_assets in by_account.items():
                for source_asset in account_assets.get(event.source_code.strip().upper(), []):
                    target_asset = _get_or_create_target_asset(investment_account_id, event.target_code)
                    merges_by_target_asset_id.setdefault(target_asset.id, []).append((event, source_asset))
                    existing_cutoff = merge_cutoff_by_asset_id.get(source_asset.id)
                    if existing_cutoff is None or event.date > existing_cutoff:
                        merge_cutoff_by_asset_id[source_asset.id] = event.date

    return splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id


def _get_or_create_target_asset(investment_account_id, code):
    code = code.strip().upper()
    existing = Asset.query.filter(
        Asset.investment_account_id == investment_account_id,
        db.func.upper(Asset.code) == code,
    ).first()
    if existing:
        return existing
    asset = Asset(investment_account_id=investment_account_id, type="acoes", code=code, name=code)
    db.session.add(asset)
    db.session.flush()
    return asset


UNIT_PRICE_PLACES = Decimal("0.000001")  # Numeric(14, 6), mesma precisao da coluna asset_transactions.unit_price


def _round_quantity(value):
    """Acoes/FIIs no Brasil so' existem em cotas inteiras (mercado
    fracionario inclusive - o sufixo F e' so' uma classe de negociacao
    diferente, a quantidade continua inteira). Um ratio de split/fusao
    nao-exato (ex: 363/17 cotas = 21.35294118...) pode deixar o produto
    ligeiramente fora de um inteiro (363.00000006) - arredonda pro inteiro
    mais proximo em vez de manter casas decimais espurias."""
    return value.quantize(Decimal("1"), rounding=ROUND_HALF_UP)


def _effective_transactions(asset, splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id, _visited=None):
    """Historico 'efetivo' de um ativo, apos aplicar desdobramentos/
    grupamentos proprios e incorporar (recursivamente) o historico de
    ativos de origem de fusoes cujo destino e' este ativo. NAO muta
    AssetTransaction - so' gera uma lista sintetica, ordenada por data, usada
    no lugar de asset.asset_transactions por qualquer calculo de
    posicao/evolucao.

    Se este proprio `asset` e' origem de uma fusao (esta em
    merge_cutoff_by_asset_id), suas transacoes ANTERIORES a essa data ja
    foram incorporadas ao destino e NAO contam aqui - o codigo pode ter
    voltado a ser negociado apos a fusao (reaberto pela corretora/B3 com o
    mesmo ticker), entao transacoes a partir da data do evento sao posicao
    PROPRIA normal deste ativo.

    Cada quantity/unit_price escalado por um ratio e' arredondado na mesma
    precisao da coluna no banco (Numeric(18,8)/Numeric(14,6)) - sem isso, um
    ratio nao-exato (ex: 363/17 cotas = 21.35294118...) propaga uma dizima
    por todo o historico convertido, mesmo em campos sem relacao direta com
    a fusao/split."""
    if _visited is None:
        _visited = set()
    if asset.id in _visited:
        return []
    _visited = _visited | {asset.id}

    cutoff = merge_cutoff_by_asset_id.get(asset.id)
    raw = [
        EffectiveTx(tx.type, tx.date, tx.quantity, tx.unit_price, tx.fee_amount, tx.fixed_income_rate_pct, tx.id)
        for tx in asset.asset_transactions
        if cutoff is None or tx.date >= cutoff
    ]

    for event, source_asset in merges_by_target_asset_id.get(asset.id, []):
        # Historico efetivo da origem SEM aplicar o cutoff dela mesma (essa
        # chamada esta processando justamente esse merge - o cutoff so' deve
        # remover as transacoes pre-fusao quando a origem e' consultada
        # diretamente por conta propria, nao aqui). Ainda aplica splits
        # proprios da origem e fusoes anteriores recebidas por ela.
        source_cutoffs_excluding_self = {k: v for k, v in merge_cutoff_by_asset_id.items() if k != source_asset.id}
        source_effective = _effective_transactions(
            source_asset, splits_by_asset_id, merges_by_target_asset_id, source_cutoffs_excluding_self, _visited
        )
        source_txs_before_event = [tx for tx in source_effective if tx.date < event.date]
        merged_tx = _merge_into_single_lot(source_txs_before_event, event.ratio, event.date)
        if merged_tx is not None:
            raw.append(merged_tx)

    raw.sort(key=lambda tx: tx.date)

    own_splits = sorted(splits_by_asset_id.get(asset.id, []), key=lambda e: e.date)
    for event in own_splits:
        to_scale = [tx for tx in raw if tx.date < event.date]
        unscaled = [tx for tx in raw if tx.date >= event.date]
        raw = _rescale_txs(to_scale, event.ratio) + unscaled
        raw.sort(key=lambda tx: tx.date)

    return raw


def _rescale_txs(txs, ratio):
    """Aplica um ratio de split/fusao a uma SEQUENCIA de transacoes, mantendo
    a soma total de quantidade exata (metodo dos maiores restos aplicado em
    sequencia: cada transacao recebe a diferenca entre o acumulado
    arredondado ate ela e o acumulado arredondado ate a anterior) - evita o
    erro que arredondar cada transacao isoladamente acumula (ex: 17 lotes de
    1 cota cada, ratio 363/17, arredondando 1-a-1 da 361 em vez de 363).
    unit_price de cada lote e' recalculado a partir do capital original
    daquele lote (quantity * unit_price), preservando o valor investido, em
    vez de dividir unit_price pelo ratio diretamente (o que propagaria
    dizimas de um ratio nao-exato)."""
    cumulative_before = Decimal("0")
    cumulative_after_rounded = Decimal("0")
    result = []
    for tx in txs:
        cumulative_before += tx.quantity
        new_cumulative_after_rounded = _round_quantity(cumulative_before * ratio)
        new_quantity = new_cumulative_after_rounded - cumulative_after_rounded
        cumulative_after_rounded = new_cumulative_after_rounded

        original_total = tx.quantity * tx.unit_price
        new_unit_price = (
            (original_total / new_quantity).quantize(UNIT_PRICE_PLACES) if new_quantity > 0 else Decimal("0")
        )
        result.append(
            EffectiveTx(tx.type, tx.date, new_quantity, new_unit_price, tx.fee_amount, tx.fixed_income_rate_pct, tx.source_tx_id)
        )
    return result


def _merge_into_single_lot(source_effective_txs, ratio, event_date):
    """Colapsa o historico inteiro (ja liquido de compras/vendas) de um
    ativo de origem de fusao em UM UNICO lote sintetico de compra, na data
    do evento, com a quantidade/preco medio convertidos pelo ratio. Manter
    varios lotes reescalados individualmente (um por transacao original da
    origem) acumula erro de arredondamento quando ha muitas transacoes
    pequenas (ex: 11 compras de 1-2 cotas cada convertidas por um ratio
    fracionario resultavam em 361 cotas em vez de 363) - agregando primeiro
    e convertendo uma unica vez, o resultado bate exatamente com a
    quantidade/valor investido que a fusao realmente representa. Retorna
    None se a origem nao tem posicao (tudo vendido antes da fusao)."""
    quantity = Decimal("0")
    cost_basis = Decimal("0")
    for tx in source_effective_txs:
        if tx.type == "buy":
            quantity += tx.quantity
            cost_basis += tx.quantity * tx.unit_price + tx.fee_amount
        else:
            avg_price = (cost_basis / quantity) if quantity > 0 else Decimal("0")
            cost_basis -= tx.quantity * avg_price
            quantity -= tx.quantity

    if quantity <= 0:
        return None

    new_quantity = _round_quantity(quantity * ratio)
    if new_quantity <= 0:
        return None
    new_unit_price = (cost_basis / new_quantity).quantize(UNIT_PRICE_PLACES)
    return EffectiveTx("buy", event_date, new_quantity, new_unit_price, Decimal("0"), None, None)


def _effective_dividends(asset, merges_by_target_asset_id, merge_cutoff_by_asset_id, _visited=None):
    """Historico 'efetivo' de dividendos de um ativo: lista de (date, amount),
    incorporando (recursivamente) os dividendos de ativos de origem de fusao
    cujo destino e' este ativo - mesma estrutura de _effective_transactions.

    Se este proprio `asset` e' origem de uma fusao (esta em
    merge_cutoff_by_asset_id), seus dividendos ANTERIORES a essa data ja
    foram incorporados ao destino e NAO contam aqui; dividendos a partir da
    data do evento sao proventos PROPRIOS normais deste ativo (o codigo pode
    ter voltado a ser negociado apos a fusao)."""
    if _visited is None:
        _visited = set()
    if asset.id in _visited:
        return []
    _visited = _visited | {asset.id}

    cutoff = merge_cutoff_by_asset_id.get(asset.id)
    raw = [(d.date, d.amount) for d in asset.dividends if cutoff is None or d.date >= cutoff]

    for event, source_asset in merges_by_target_asset_id.get(asset.id, []):
        # Historico efetivo da origem SEM aplicar o cutoff dela mesma (essa
        # chamada esta processando justamente esse merge), igual
        # _effective_transactions - so' os dividendos pagos ANTES do evento
        # sao incorporados ao destino.
        source_cutoffs_excluding_self = {k: v for k, v in merge_cutoff_by_asset_id.items() if k != source_asset.id}
        source_effective = _effective_dividends(
            source_asset, merges_by_target_asset_id, source_cutoffs_excluding_self, _visited
        )
        raw += [(date, amount) for date, amount in source_effective if date < event.date]

    return raw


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


def _lot_rate_pct(asset: Asset, tx):
    """Taxa contratada de um lote (compra) especifico: usa a taxa gravada na
    propria transacao (cada compra trava a taxa de mercado do dia) e cai para
    a taxa do ativo so' como fallback de transacoes antigas, de antes desta
    coluna existir na compra."""
    return tx.fixed_income_rate_pct if tx.fixed_income_rate_pct is not None else asset.fixed_income_rate_pct


def _pre_fixado_projected_value(asset: Asset, as_of: dt.date):
    """Valor atual (ou projetado para um `as_of` passado, ex: um mes do
    grafico de evolucao) de um ativo pre-fixado: cada compra rende juros
    compostos (dias uteis/252), na taxa contratada naquela propria compra,
    desde sua propria data ate `as_of` (ou o vencimento, o que vier primeiro -
    o titulo "congela" apos vencer). Ignora transacoes posteriores a `as_of`
    (necessario para reconstruir um ponto passado do grafico). Vendas
    reduzem a base restante proporcionalmente (mesmo metodo de custo medio
    usado em _asset_position, sem FIFO/LIFO)."""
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


def _pos_fixado_projected_value(asset: Asset, as_of: dt.date, daily_rates=None):
    """Valor atual (ou projetado para um `as_of` passado, ex: um mes do
    grafico de evolucao) de um ativo pos-fixado (ex: 110% do CDI): cada
    compra rende juros compostos diarios do indexador desde sua propria data
    ate `as_of` (ou o vencimento, o que vier primeiro). Ignora transacoes
    posteriores a `as_of`. Mesma logica de custo medio de
    _pre_fixado_projected_value para vendas parciais.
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


def _fixed_income_month_value(asset: Asset, as_of: dt.date, daily_rates):
    """Valor projetado (juros compostos reais, nao preco unitario achatado)
    de um ativo pre-fixado ou pos-fixado CDI/Selic num mes passado do grafico
    de evolucao. `daily_rates` e' a serie do indexador ja buscada para o
    ativo (None se nao aplicavel/nao pos-fixado). Retorna None para IPCA+ e
    qualquer outro caso sem calculo automatico confiavel - quem chama cai de
    volta no preco unitario atual (ver _asset_position para o motivo do
    IPCA+ nao ter calculo automatico: marcacao a mercado, nao "na curva")."""
    if asset.type != "renda_fixa":
        return None
    if asset.fixed_income_type == "pre_fixado":
        return _pre_fixado_projected_value(asset, as_of)
    if asset.fixed_income_type == "pos_fixado" and daily_rates is not None:
        return _pos_fixado_projected_value(asset, as_of, daily_rates=daily_rates)
    return None


def _asset_position(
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
    _resolve_market_events_for_assets) ajustam o historico por eventos
    societarios de mercado (desdobramento/incorporacao) antes do calculo -
    todos default vazio, comportamento identico ao de antes da feature para
    quem nao chama com esses mapas."""
    splits_by_asset_id = splits_by_asset_id or {}
    merges_by_target_asset_id = merges_by_target_asset_id or {}
    merge_cutoff_by_asset_id = merge_cutoff_by_asset_id or {}

    quantity = Decimal("0")
    cost_basis = Decimal("0")
    avg_price = Decimal("0")

    # _effective_transactions ja filtra as transacoes da origem de uma fusao
    # pela data de corte (so' conta o que foi negociado A PARTIR do evento,
    # ja que o que veio antes foi incorporado ao destino) - nao ha mais
    # necessidade de zerar a posicao aqui incondicionalmente.
    txs = _effective_transactions(asset, splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id)
    for tx in txs:
        if tx.type == "buy":
            cost_basis += tx.quantity * tx.unit_price + tx.fee_amount
            quantity += tx.quantity
            avg_price = (cost_basis / quantity).quantize(UNIT_PRICE_PLACES) if quantity > 0 else Decimal("0")
        else:
            cost_basis -= tx.quantity * avg_price
            quantity -= tx.quantity

    if asset.type == "renda_fixa" and asset.fixed_income_type == "pre_fixado":
        current_value = _pre_fixado_projected_value(asset, dt.date.today())
    elif asset.type == "renda_fixa" and asset.fixed_income_type == "pos_fixado":
        current_value = _pos_fixado_projected_value(asset, dt.date.today())
        if current_value is None:
            current_value = (quantity * asset.current_unit_price) if asset.current_unit_price is not None else None
    else:
        current_value = (quantity * asset.current_unit_price) if asset.current_unit_price is not None else None
    # include_dividends=False: quem so' precisa de valor atual/custo (ex: serie de
    # lucro) nao carrega nem soma proventos.
    dividends_total = Decimal("0")
    if include_dividends:
        effective_dividends = _effective_dividends(asset, merges_by_target_asset_id, merge_cutoff_by_asset_id)
        zeroed_cutoff = _last_zeroed_date(txs)
        if zeroed_cutoff is not None:
            effective_dividends = [(date, amount) for date, amount in effective_dividends if date > zeroed_cutoff]
        dividends_total = sum((amount for _, amount in effective_dividends), Decimal("0"))

    base_value = current_value if current_value is not None else cost_basis
    total_return_pct = (
        float(((base_value + dividends_total) / cost_basis - 1) * 100) if cost_basis > 0 else None
    )

    realized_profit = None
    if _is_value_based(asset) and any(tx.type == "sell" for tx in asset.asset_transactions):
        realized_profit = sum(item["net_profit"] for item in _fixed_income_realized(asset).values())

    rebought_on = _rebought_date(txs)

    return {
        "quantity": float(quantity),
        "avg_unit_price": float(avg_price),
        "rebought_on": rebought_on.isoformat() if rebought_on else None,
        "invested_amount": float(cost_basis.quantize(Decimal("0.01"))),
        "current_amount": float(current_value) if current_value is not None else None,
        "dividends_total": float(dividends_total),
        "total_return_pct": total_return_pct,
        "realized_profit": realized_profit,
    }


def _quantity_as_of(
    asset: Asset, as_of: dt.date, splits_by_asset_id=None, merges_by_target_asset_id=None, merge_cutoff_by_asset_id=None
):
    """Quantidade em carteira ao fim de `as_of` (inclusive), com os mesmos
    ajustes de split/fusao de _asset_position. Usada para materializar
    proventos recorrentes pela posicao que o ativo tinha NA DATA do
    pagamento, nao pela posicao de hoje."""
    quantity = Decimal("0")
    for tx in _effective_transactions(
        asset, splits_by_asset_id or {}, merges_by_target_asset_id or {}, merge_cutoff_by_asset_id or {}
    ):
        if tx.date > as_of:
            break
        quantity += tx.quantity if tx.type == "buy" else -tx.quantity
    return max(quantity, Decimal("0"))


def _asset_to_dict(
    asset: Asset, splits_by_asset_id=None, merges_by_target_asset_id=None, merge_cutoff_by_asset_id=None
):
    data = asset.to_dict()
    data["position"] = _asset_position(asset, splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id)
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

# Quantidades provisorias de um resgate recem-lancado, antes de
# _sync_fixed_income_redemptions derivar a quantidade real: o minimo
# representavel (resgate parcial) ou um valor acima de qualquer posicao
# (resgate total). Numeric(18, 8) em asset_transactions.quantity.
UNIT_QUANTITY_EPSILON = Decimal("0.00000001")
PARTIAL_REDEMPTION_MARKER = UNIT_QUANTITY_EPSILON
FULL_REDEMPTION_MARKER = Decimal("1000000000")


def _is_value_based(asset: Asset) -> bool:
    """True quando o ativo e' lancado por valor (sem quantidade/preco
    unitario): so' os titulos cujo valor atual o app calcula sozinho."""
    if asset.type != "renda_fixa":
        return False
    if asset.fixed_income_type == "pre_fixado":
        return asset.maturity_date is not None
    if asset.fixed_income_type == "pos_fixado":
        return (asset.fixed_income_indexer or "").strip().upper() in INDEXER_SGS_CODES
    return False


def _format_money(value, currency):
    text = f"{Decimal(value):,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return f"{CURRENCY_SYMBOLS.get(currency, currency)} {text}"


def _money_float(value):
    return float(Decimal(value).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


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


def _fixed_income_ordered_txs(asset, fresh=False):
    """Operacoes do ativo em ordem cronologica (aportes antes de resgates no
    mesmo dia). `fresh` le do banco (inclui o que acabou de ser flushado)."""
    if fresh:
        txs = AssetTransaction.query.filter(AssetTransaction.asset_id == asset.id).all()
    else:
        txs = list(asset.asset_transactions)
    return sorted(
        txs, key=lambda tx: (tx.date, 0 if tx.type == "buy" else 1, tx.created_at.timestamp() if tx.created_at else 0)
    )


def _fixed_income_ledger(asset, txs, as_of=None):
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


def _sync_fixed_income_redemptions(asset):
    """Valida e normaliza os resgates de um ativo por valor, depois de uma
    criacao/edicao/exclusao de operacao (ja flushada, ainda sem commit): cada
    resgate guarda a quantidade derivada que corresponde a fracao do valor que
    saiu, e nenhum resgate pode passar do saldo estimado da posicao na data.
    Em caso de erro desfaz a transacao inteira."""
    txs = _fixed_income_ordered_txs(asset, fresh=True)
    _, _, results = _fixed_income_ledger(asset, txs)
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


def _fixed_income_realized(asset):
    """{id da operacao de resgate: lucro realizado} de um ativo por valor.
    principal = custo da parte resgatada; lucro bruto = valor resgatado -
    principal; lucro liquido desconta o imposto/taxa retido no resgate."""
    txs = _fixed_income_ordered_txs(asset)
    _, _, results = _fixed_income_ledger(asset, txs)
    fee_by_key = {tx.id: tx.fee_amount for tx in txs if tx.type == "sell"}
    return {
        result.key: {
            "principal": _money_float(result.principal_out),
            "gross_profit": _money_float(result.yield_out),
            "net_profit": _money_float(result.yield_out - fee_by_key[result.key]),
            "full": result.full,
        }
        for result in results
    }


def _units_realized(asset, splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id):
    """{id da operacao de venda: lucro realizado} de um ativo negociado por
    quantidade (acoes, FIIs, cripto, IPCA+...), pelo custo medio - o mesmo
    criterio da apuracao do IR. Usa o historico efetivo (desdobramentos e
    fusoes aplicados), entao uma venda depois de um split compara com o custo
    certo. Compras de um dia entram antes das vendas do mesmo dia."""
    txs = sorted(
        _effective_transactions(asset, splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id),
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
                "principal": _money_float(sold_cost),
                "gross_profit": _money_float(proceeds - sold_cost),
                "net_profit": _money_float(proceeds - tx.fee_amount - sold_cost),
                "full": quantity <= 0,
            }
    return result


def _settle_matured_fixed_income(asset: Asset):
    """Resgate automatico: quando um titulo pre-fixado ou pos-fixado passa do
    vencimento e ainda tem posicao em aberto, gera a venda pelo valor
    projetado na data de vencimento"""
    if asset.type != "renda_fixa" or asset.fixed_income_type not in ("pre_fixado", "pos_fixado"):
        return
    if asset.maturity_date is None:
        return
    if asset.maturity_date > dt.date.today():
        return

    position = _asset_position(asset)
    quantity = Decimal(str(position["quantity"]))
    if quantity <= 0:
        return

    if asset.fixed_income_type == "pre_fixado":
        redemption_value = _pre_fixado_projected_value(asset, asset.maturity_date)
    else:
        redemption_value = _pos_fixado_projected_value(asset, asset.maturity_date)
    if redemption_value is None or redemption_value <= 0:
        return

    account = asset.investment_account.account
    category = _get_or_create_transfer_category(g.current_user.id)
    label = asset.code or asset.name

    tx = Transaction(
        user_id=g.current_user.id,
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


def _settle_all_matured_fixed_income(user_id):
    inv_account_ids = [ia.id for ia in _owned_investment_accounts()]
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
        _settle_matured_fixed_income(asset)
    if assets:
        commit_if_dirty()


def _apply_cached_crypto_prices(assets, currency_by_ia_id):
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


def _apply_cached_stock_prices(assets, currency_by_ia_id):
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


@investments_bp.get("/assets")
@login_required
def list_assets():
    _settle_all_matured_fixed_income(g.current_user.id)

    inv_accounts = _owned_investment_accounts()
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
    splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id = _resolve_market_events_for_assets(
        all_assets
    )
    # _resolve_market_events_for_assets pode ter criado (via flush) um Asset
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

    _apply_cached_crypto_prices(all_assets, currency_by_ia_id)
    _apply_cached_stock_prices(all_assets, currency_by_ia_id)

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
    _asset_position) em torno de um evento de split/fusao ainda nao
    processado, mas serve bem para o unico uso que faz dela: filtrar quais
    ativos ainda tem posicao > 0 ao vender (o modal so' usa isso como
    contagem grosseira, a validacao real de quantidade acontece no backend
    ao confirmar a venda)."""
    inv_accounts = _owned_investment_accounts()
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
            splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id = _resolve_market_events_for_assets(
                all_account_assets
            )
            commit_if_dirty()
            for event, source_asset in merges_by_target_asset_id.get(target_asset.id, []):
                source_effective = _effective_transactions(
                    source_asset, splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id
                )
                merged_tx = _merge_into_single_lot(source_effective, event.ratio, event.date)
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
            if _is_value_based(asset):
                realized_by_asset_id[asset.id] = _fixed_income_realized(asset)
            else:
                if not market_events:
                    market_events.append(_resolve_market_events_for_assets(owned_assets))
                    commit_if_dirty()
                realized_by_asset_id[asset.id] = _units_realized(asset, *market_events[0])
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


def _month_start(d: dt.date) -> dt.date:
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


def _price_on_or_before(asset, currency, date):
    """Preco cacheado (cripto ou acoes/FII) na data exata ou antes dela,
    usado so' pelo primeiro ponto do grafico de um ativo individual (ver
    exact_first_day em _compute_asset_evolution). Retorna None se o tipo nao
    tiver preco historico cacheado (renda fixa/fundos/outro) ou o cache
    ainda nao cobrir essa data."""
    if asset.type == "cripto":
        symbol = resolve_symbol(asset.code)
        if symbol and currency in COINGECKO_VS_CURRENCIES:
            return get_crypto_price_on_or_before(symbol, currency, date)
    elif asset.type in ("acoes", "fii") and asset.code and currency in YAHOO_CURRENCY_SUFFIX:
        return get_stock_price_on_or_before(asset.code.strip().upper(), currency, date)
    return None


def _compute_asset_evolution(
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
    _resolve_market_events_for_assets): a origem de uma fusao tem, via
    _effective_transactions, apenas as transacoes ANTERIORES a data do
    evento removidas (ja incorporadas ao destino) - transacoes a partir da
    data do evento continuam contando como posicao propria dela normalmente,
    sem duplicar nada (o que foi incorporado ao destino nunca aparece aqui de
    novo)."""
    splits_by_asset_id = splits_by_asset_id or {}
    merges_by_target_asset_id = merges_by_target_asset_id or {}
    merge_cutoff_by_asset_id = merge_cutoff_by_asset_id or {}

    last = _month_start(today)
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
        asset.id: _effective_transactions(asset, splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id)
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
                # "Valor atual" (_asset_position, com juros compostos para
                # pre-fixado) em vez de recalcular cru - garante que o ultimo
                # ponto do grafico bata com o card. current_amount_by_asset_id
                # ja vem convertido para BRL quando aplicavel.
                current_value = current_amount_by_asset_id.get(str(asset.id))
                current_total += Decimal(str(current_value)) if current_value is not None else cost_basis * fx_factor
            else:
                month_end_cutoff = min(month_end - dt.timedelta(days=1), today)
                projected = _fixed_income_month_value(asset, month_end_cutoff, daily_rates_by_asset_id.get(asset.id))
                exact_day_price = None
                if exact_first_day and month_start == first_month and txs:
                    exact_day_price = _price_on_or_before(asset, currency_by_ia_id.get(asset.investment_account_id), txs[0].date)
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


@investments_bp.get("/assets/<uuid:asset_id>/evolution")
@login_required
def asset_evolution(asset_id):
    asset = _owned_asset(asset_id)
    if asset is None:
        raise ApiError("Ativo não encontrado", 404)

    # Resolve eventos de mercado usando TODOS os ativos do usuario (nao so'
    # este), ja que o historico efetivo deste ativo pode depender de um
    # ativo de origem de fusao que e' um Asset diferente.
    inv_accounts = _owned_investment_accounts()
    inv_account_ids = [ia.id for ia in inv_accounts]
    all_assets = (
        Asset.query.filter(Asset.investment_account_id.in_(inv_account_ids))
        .options(selectinload(Asset.asset_transactions), selectinload(Asset.dividends))
        .all()
        if inv_account_ids
        else [asset]
    )
    splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id = _resolve_market_events_for_assets(
        all_assets
    )
    commit_if_dirty()

    effective_txs = _effective_transactions(
        asset, splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id
    )
    if not effective_txs:
        return {"evolution": []}

    today = dt.date.today()
    earliest_date = min(tx.date for tx in effective_txs)
    cursor = _month_start(earliest_date)
    last = _month_start(today)
    months = []
    while cursor <= last:
        months.append(cursor)
        cursor = add_months(cursor, 1)

    accounts_by_ia_id = {asset.investment_account_id: asset.investment_account.account}
    currency_by_ia_id = {k: v.currency for k, v in accounts_by_ia_id.items()}
    # list_assets aplica o preco cacheado antes de montar a resposta - sem
    # isso aqui, current_unit_price fica None em memoria para ativos sem
    # preco salvo persistentemente, e o fallback em _compute_asset_evolution
    # cai no cost_basis (investido), fazendo "atual" bater com "investido".
    _apply_cached_crypto_prices([asset], currency_by_ia_id)
    _apply_cached_stock_prices([asset], currency_by_ia_id)

    position = _asset_position(asset, splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id)
    current_amount_by_asset_id = {str(asset.id): position["current_amount"]}

    # fx_rates=None e bank_filter=None mantem o valor na moeda nativa do
    # ativo (sem conversao BRL) - consistente com a mesma convencao usada em
    # investments_summary quando um bank_id especifico e' filtrado.
    evolution = _compute_asset_evolution(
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
    _settle_all_matured_fixed_income(g.current_user.id)

    bank_filter = request.args.get("bank_id")

    inv_accounts = _owned_investment_accounts()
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
    splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id = _resolve_market_events_for_assets(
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
    _apply_cached_crypto_prices(all_assets, currency_by_ia_id_all)
    _apply_cached_stock_prices(all_assets, currency_by_ia_id_all)
    assets_result = []
    for asset in all_assets:
        account = accounts_by_ia_id[asset.investment_account_id]
        if bank_filter and str(account.bank_id) != bank_filter:
            continue
        bank = banks_by_id.get(account.bank_id)
        data = asset.to_dict()
        position = _asset_position(asset, splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id)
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
    _compute_asset_evolution, que ja bate em stock_prices/crypto_prices e
    projeta renda fixa) e' bem mais pesado que o resto do summary, que so'
    olha o estado de hoje - isolado aqui pra nao atrasar o carregamento do
    resto da pagina de investimentos.

    Com `bank_id`, a serie e' so' das contas dessa corretora (sempre em BRL).
    Cada mes traz tambem `cdi`: o rendimento do CDI no mes (%), referencia para
    a rentabilidade da carteira pelo metodo de cotas, feita na tela."""
    _settle_all_matured_fixed_income(g.current_user.id)

    bank_filter = request.args.get("bank_id")
    inv_accounts = _owned_investment_accounts()
    if bank_filter:
        inv_accounts = [ia for ia in inv_accounts if str(ia.account.bank_id) == bank_filter]
    if not inv_accounts:
        return {"evolution": []}

    # Resultado pre-calculado (tabela computed_cache) enquanto os dados de
    # entrada nao mudarem: reconstruir o historico mensal inteiro e' a conta
    # mais pesada do app, e so' muda com uma operacao/cotacao nova.
    fingerprint = _profit_evolution_fingerprint(inv_accounts)
    return get_or_compute(
        g.current_user.id,
        "investments.profit_evolution" + (f":{bank_filter}" if bank_filter else ""),
        fingerprint,
        lambda: _build_profit_evolution(inv_accounts),
    )


PROFIT_EVOLUTION_CACHE_VERSION = "v3"


def _profit_evolution_fingerprint(inv_accounts):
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


def _build_profit_evolution(inv_accounts):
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
    splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id = _resolve_market_events_for_assets(
        all_assets
    )
    commit_if_dirty()

    currency_by_ia_id_all = {ia.id: accounts_by_ia_id[ia.id].currency for ia in inv_accounts}
    _apply_cached_crypto_prices(all_assets, currency_by_ia_id_all)
    _apply_cached_stock_prices(all_assets, currency_by_ia_id_all)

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
    cursor = _month_start(earliest_date)
    last = _month_start(today)
    months = []
    while cursor <= last:
        months.append(cursor)
        cursor = add_months(cursor, 1)

    current_amount_by_asset_id = {}
    for asset in all_assets:
        position = _asset_position(
            asset, splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id, include_dividends=False
        )
        currency = currency_by_ia_id_all.get(asset.investment_account_id)
        current_value = position["current_amount"]
        if currency and currency != "BRL" and current_value is not None:
            current_value = float(convert_to_brl(Decimal(str(current_value)), currency, fx_rates))
        current_amount_by_asset_id[str(asset.id)] = current_value

    asset_evolution = _compute_asset_evolution(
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
    asset = _owned_asset(asset_id)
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
    asset = _owned_asset(asset_id)
    if asset is None:
        raise ApiError("Ativo não encontrado", 404)
    if asset.asset_transactions:
        raise ApiError("Não é possível excluir um ativo com compras ou vendas registradas", 400)

    db.session.delete(asset)
    db.session.commit()
    return {"ok": True}


def _create_asset_transaction(asset, kind, data):
    value_based = _is_value_based(asset)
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
    category = _get_or_create_transfer_category(g.current_user.id)

    splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id = _resolve_market_events_for_account(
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
            position = _asset_position(asset, splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id)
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
    asset = _owned_asset(asset_id)
    if asset is None:
        raise ApiError("Ativo não encontrado", 404)

    data = request.get_json(silent=True) or {}
    asset_tx = _create_asset_transaction(asset, "buy", data)
    return {"asset_transaction": asset_tx.to_dict(), "asset": _asset_to_dict(asset)}, 201


@investments_bp.post("/assets/<uuid:asset_id>/sell")
@login_required
def sell_asset(asset_id):
    asset = _owned_asset(asset_id)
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

    value_based = _is_value_based(asset)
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
            splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id = _resolve_market_events_for_account(
                asset.investment_account_id
            )
            effective_txs = _effective_transactions(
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

    if _is_value_based(asset):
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
    asset = _owned_asset(asset_id)
    if asset is None:
        raise ApiError("Ativo não encontrado", 404)
    if not _is_value_based(asset):
        raise ApiError("Este ativo não é lançado por valor", 400)

    date_raw = request.args.get("date")
    try:
        as_of = dt.date.fromisoformat(date_raw) if date_raw else dt.date.today()
    except ValueError:
        raise ApiError("Data inválida", 400)

    exclude_id = request.args.get("exclude")
    txs = [tx for tx in _fixed_income_ordered_txs(asset) if str(tx.id) != exclude_id]
    value_fn, lots, _ = _fixed_income_ledger(asset, txs, as_of=as_of)
    value, principal = position_snapshot(lots, as_of, value_fn)
    return {"as_of": as_of.isoformat(), "value": float(value), "principal": float(principal)}
