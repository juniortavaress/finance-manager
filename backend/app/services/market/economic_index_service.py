import bisect
import datetime as dt
import json
import logging
import threading
import time
import urllib.request
from decimal import Decimal

from app.core.extensions import db
from app.models import EconomicIndexRate

logger = logging.getLogger(__name__)

BCB_SGS_BASE_URL = "https://api.bcb.gov.br/dados/serie/bcdata.sgs.{code}/dados"

# Series SGS do Banco Central: taxa diaria em percentual (ex: 0.052531 =
# 0,052531% no dia). CDI e Selic tem historico diario publicado com poucos
# dias uteis de defasagem.
INDEXER_SGS_CODES = {"CDI": 12, "SELIC": 11}


def _normalize_indexer(indexer):
    if not indexer:
        return None
    key = indexer.strip().upper()
    return key if key in INDEXER_SGS_CODES else None


def _fetch_bcb_series(sgs_code, start_date, end_date):
    """Busca a serie diaria bruta do BCB entre start_date e end_date
    (inclusive). Retorna lista de (date, Decimal) ordenada por data, ou []
    se a API falhar - quem chama cai de volta no que ja estiver cacheado."""
    url = (
        f"{BCB_SGS_BASE_URL.format(code=sgs_code)}?formato=json"
        f"&dataInicial={start_date.strftime('%d/%m/%Y')}&dataFinal={end_date.strftime('%d/%m/%Y')}"
    )
    req = urllib.request.Request(url, headers={"User-Agent": "finance-manager/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
    except Exception:
        logger.warning("Falha ao buscar serie SGS %s do BCB", sgs_code, exc_info=True)
        return []

    result = []
    for entry in payload:
        try:
            date = dt.datetime.strptime(entry["data"], "%d/%m/%Y").date()
            rate = Decimal(entry["valor"])
        except (KeyError, ValueError):
            continue
        result.append((date, rate))
    return result


def _ensure_rates_cached(indexer, start_date, end_date):
    """Garante que economic_index_rates tem a serie de `indexer` cobrindo
    [start_date, end_date], buscando do BCB so' os dias que faltam (por
    trecho contiguo faltante, nao dia a dia) e persistindo via upsert."""
    sgs_code = INDEXER_SGS_CODES[indexer]
    existing_dates = {
        row.date
        for row in EconomicIndexRate.query.filter(
            EconomicIndexRate.indexer == indexer,
            EconomicIndexRate.date >= start_date,
            EconomicIndexRate.date <= end_date,
        ).all()
    }

    missing_ranges = []
    cursor = start_date
    while cursor <= end_date:
        if cursor in existing_dates or cursor.weekday() >= 5:
            cursor += dt.timedelta(days=1)
            continue
        range_start = cursor
        while cursor <= end_date and (cursor.weekday() >= 5 or cursor not in existing_dates):
            cursor += dt.timedelta(days=1)
        missing_ranges.append((range_start, cursor - dt.timedelta(days=1)))

    for range_start, range_end in missing_ranges:
        fetched = _fetch_bcb_series(sgs_code, range_start, range_end)
        for date, rate in fetched:
            db.session.merge(EconomicIndexRate(indexer=indexer, date=date, rate_pct=rate))
        if fetched:
            db.session.commit()
            invalidate_series_cache()


def refresh_daily_rates(indexer, start_date, end_date):
    """Garante que economic_index_rates tem a serie de `indexer` cobrindo
    (start_date, end_date] em cache, buscando do BCB o que faltar. Bate em
    rede - so' deve ser chamado pela rotina de warm-up em background, nunca
    no caminho sincrono de uma requisicao que o usuario esta esperando (ver
    market_data_service)."""
    indexer = _normalize_indexer(indexer)
    if not indexer or end_date <= start_date:
        return
    _ensure_rates_cached(indexer, start_date + dt.timedelta(days=1), end_date)


def get_daily_rates(indexer, start_date, end_date):
    """Serie diaria de taxa (percentual ao dia, Decimal) de `indexer` (CDI ou
    Selic) entre start_date (exclusive) e end_date (inclusive), lida do cache
    em `economic_index_rates`. Nunca bate no BCB aqui - quem mantem o cache
    atualizado e' refresh_daily_rates, chamado pela rotina de warm-up.
    Retorna {date: Decimal} apenas com os dias que tem taxa publicada (dias
    uteis; findes de semana/feriados nao tem publicacao propria no SGS)."""
    indexer = _normalize_indexer(indexer)
    if not indexer or end_date <= start_date:
        return {}

    dates, rates = _load_series(indexer)
    lo = bisect.bisect_right(dates, start_date)
    hi = bisect.bisect_right(dates, end_date)
    return dict(zip(dates[lo:hi], rates[lo:hi]))


def monthly_returns_pct(indexer, months, today):
    """Rendimento acumulado de `indexer` em cada mes de `months` (datas do dia
    1), em percentual: produto de (1 + taxa diaria) nos dias uteis do mes, ate
    `today` no mes corrente. Le so' o cache (ver get_daily_rates); um mes sem
    nenhuma taxa cacheada vira None, para nao ser confundido com rendimento
    zero."""
    result = []
    for month_start in months:
        next_month = (month_start.replace(day=28) + dt.timedelta(days=4)).replace(day=1)
        end = min(next_month - dt.timedelta(days=1), today)
        rates = get_daily_rates(indexer, month_start - dt.timedelta(days=1), end)
        if not rates:
            result.append(None)
            continue
        factor = Decimal("1")
        for rate in rates.values():
            factor *= Decimal("1") + rate / Decimal("100")
        result.append(float((factor - Decimal("1")) * Decimal("100")))
    return result


# Serie inteira de cada indexador em memoria (~1000 linhas por indexador): a
# serie so' cresce no fim e nunca e' reescrita, entao ler uma vez e fatiar por
# bisect poupa uma ida ao banco por ativo pos-fixado em cada requisicao.
_SERIES_TTL_SECONDS = 600
_series_cache = {}
_series_lock = threading.Lock()


def _load_series(indexer):
    now = time.monotonic()
    with _series_lock:
        cached = _series_cache.get(indexer)
        if cached and now - cached[0] < _SERIES_TTL_SECONDS:
            return cached[1], cached[2]

    rows = (
        db.session.query(EconomicIndexRate.date, EconomicIndexRate.rate_pct)
        .filter(EconomicIndexRate.indexer == indexer)
        .order_by(EconomicIndexRate.date)
        .all()
    )
    dates = [row[0] for row in rows]
    rates = [row[1] for row in rows]
    with _series_lock:
        _series_cache[indexer] = (now, dates, rates)
    return dates, rates


def invalidate_series_cache():
    with _series_lock:
        _series_cache.clear()
