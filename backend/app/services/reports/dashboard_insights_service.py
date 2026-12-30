"""Contas do Dashboard (insights do mes): previsao de sobra, gasto acumulado dia
a dia, gasto por dia e media por categoria.

So' funcoes puras sobre listas ja convertidas para reais: a rota
(routes/dashboard_insights.py) busca no banco e chama estas funcoes, e os
testes (tests/test_dashboard_insights.py) usam dados montados na mao.

Definicoes usadas em todo o modulo:
- "saiu" (gasto do mes): debito/pix/outros em conta corrente pela data da
  transacao + faturas de cartao pela data de fechamento.
"""

import datetime as dt
from dataclasses import dataclass
from decimal import Decimal
from typing import Optional
from app.services.accounts.finance_service import month_bounds


ZERO = Decimal("0")


@dataclass(frozen=True)
class Movement:
    """Uma transacao ja em reais, so' com o que as contas precisam."""

    date: dt.date
    type: str  # "income" | "expense"
    amount: Decimal
    category_id: Optional[str] = None
    counts_in_checking: bool = False  # entra no "saiu"/"entrou" pela data (conta corrente, fora do cartao)


@dataclass(frozen=True)
class InvoiceTotal:
    """Total de uma fatura (em reais) na data em que ela fecha."""

    closing_date: dt.date
    amount: Decimal


def shift_month(year: int, month: int, delta: int):
    y, m0 = divmod(year * 12 + (month - 1) + delta, 12)
    return y, m0 + 1


def elapsed_days(year: int, month: int, today: dt.date) -> int:
    """Dias do mes ja vividos: o mes inteiro se ja passou, 0 se ainda nao comecou."""
    start, end = month_bounds(year, month)
    if today < start:
        return 0
    if today > end:
        return end.day
    return today.day


def same_period_last_year(year: int, today: dt.date) -> dt.date:
    """Ate que dia do ano anterior a `year` comparar: o mesmo dia de hoje no ano
    atual (29/02 vira 28/02), ou o ano inteiro se `year` ja' fechou."""
    if year != today.year:
        return dt.date(year - 1, 12, 31)
    _, month_end = month_bounds(year - 1, today.month)
    return month_end.replace(day=min(today.day, month_end.day))


def spent_by_day(movements, invoices, start: dt.date, end: dt.date):
    """{data: quanto saiu no dia} entre start e end (inclusive), na regra do "saiu"."""
    by_day = {}
    for m in movements:
        if m.type == "expense" and m.counts_in_checking and start <= m.date <= end:
            by_day[m.date] = by_day.get(m.date, ZERO) + m.amount
    for inv in invoices:
        if start <= inv.closing_date <= end:
            by_day[inv.closing_date] = by_day.get(inv.closing_date, ZERO) + inv.amount
    return by_day


def income_total(movements, start: dt.date, end: dt.date) -> Decimal:
    return sum(
        (m.amount for m in movements if m.type == "income" and m.counts_in_checking and start <= m.date <= end),
        ZERO,
    )


def expenses_by_day(movements, start: dt.date, end: dt.date):
    """{data: todas as despesas do dia} entre start e end, pela data da compra
    (dia a dia, recorrentes e parcelas; inclui compras no cartao)."""
    by_day = {}
    for m in movements:
        if m.type == "expense" and start <= m.date <= end:
            by_day[m.date] = by_day.get(m.date, ZERO) + m.amount
    return by_day


def cumulative(by_day, start: dt.date, days: int):
    """Acumulado do dia 1 ao dia `days`: lista com `days` valores."""
    result = []
    running = ZERO
    for i in range(days):
        running += by_day.get(start + dt.timedelta(days=i), ZERO)
        result.append(running)
    return result


def pct_change(current: Decimal, previous: Decimal):
    if previous == 0:
        return None
    return float((current - previous) / previous * 100)


def forecast_leftover(income: Decimal, spent: Decimal, scheduled: Decimal) -> Decimal:
    """Sobra prevista no fim do mes: a renda prevista (o que entrou e o que ainda
    entra) menos o que ja saiu e o que esta programado (recorrentes, parcelas e
    faturas). Nao estima o gasto do dia a dia."""
    return income - spent - scheduled


def category_totals(movements, start: dt.date, end: dt.date):
    """{categoria: total de despesas} no periodo (todas as formas de pagamento, pela data)."""
    totals = {}
    for m in movements:
        if m.type == "expense" and m.category_id and start <= m.date <= end:
            totals[m.category_id] = totals.get(m.category_id, ZERO) + m.amount
    return totals


def category_averages(movements, year: int, month: int, months: int = 3):
    """{categoria: media mensal} dos `months` meses anteriores ao mes dado."""
    sums = {}
    for back in range(1, months + 1):
        start, end = month_bounds(*shift_month(year, month, -back))
        for cat, total in category_totals(movements, start, end).items():
            sums[cat] = sums.get(cat, ZERO) + total
    return {cat: total / months for cat, total in sums.items()}
