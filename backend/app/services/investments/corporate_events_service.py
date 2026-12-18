"""Eventos corporativos (desdobramento, grupamento, incorporacao) aplicados as operacoes:
devolve as transacoes e proventos "efetivos" de cada ativo."""

from collections import namedtuple
from decimal import Decimal, ROUND_HALF_UP

from sqlalchemy.orm import selectinload

from app.core.extensions import commit_if_dirty, db
from app.models import Asset, MarketCorporateEvent





CORPORATE_EVENT_ELIGIBLE_TYPES = ("acoes", "fii")


EffectiveTx = namedtuple(
    "EffectiveTx", ["type", "date", "quantity", "unit_price", "fee_amount", "fixed_income_rate_pct", "source_tx_id"]
)


def resolve_market_events_for_account(investment_account_id):
    """Atalho de resolve_market_events_for_assets para quando so' se precisa
    resolver eventos no escopo de UMA conta de investimento (ex: validar
    saldo/posicao ao comprar/vender um ativo especifico) - evita repetir a
    mesma query/selectinload em cada call site."""
    account_assets = (
        Asset.query.filter(Asset.investment_account_id == investment_account_id)
        .options(selectinload(Asset.asset_transactions), selectinload(Asset.dividends))
        .all()
    )
    result = resolve_market_events_for_assets(account_assets)
    commit_if_dirty()
    return result


def resolve_market_events_for_assets(assets):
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


def effective_transactions(asset, splits_by_asset_id, merges_by_target_asset_id, merge_cutoff_by_asset_id, _visited=None):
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
        source_effective = effective_transactions(
            source_asset, splits_by_asset_id, merges_by_target_asset_id, source_cutoffs_excluding_self, _visited
        )
        source_txs_before_event = [tx for tx in source_effective if tx.date < event.date]
        merged_tx = merge_into_single_lot(source_txs_before_event, event.ratio, event.date)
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


def merge_into_single_lot(source_effective_txs, ratio, event_date):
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


def effective_dividends(asset, merges_by_target_asset_id, merge_cutoff_by_asset_id, _visited=None):
    """Historico 'efetivo' de dividendos de um ativo: lista de (date, amount),
    incorporando (recursivamente) os dividendos de ativos de origem de fusao
    cujo destino e' este ativo - mesma estrutura de effective_transactions.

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
        # effective_transactions - so' os dividendos pagos ANTES do evento
        # sao incorporados ao destino.
        source_cutoffs_excluding_self = {k: v for k, v in merge_cutoff_by_asset_id.items() if k != source_asset.id}
        source_effective = effective_dividends(
            source_asset, merges_by_target_asset_id, source_cutoffs_excluding_self, _visited
        )
        raw += [(date, amount) for date, amount in source_effective if date < event.date]

    return raw
