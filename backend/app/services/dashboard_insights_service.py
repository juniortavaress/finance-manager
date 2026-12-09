"""Contas do Dashboard novo (insights do mes): ritmo de gasto, previsao de sobra,
gasto acumulado dia a dia, gasto por dia e media por categoria.

So' funcoes puras sobre listas ja convertidas para reais: a rota
(routes/dashboard_insights.py) busca no banco e chama estas funcoes, e os
testes (tests/test_dashboard_insights.py) usam dados montados na mao.

Definicoes usadas em todo o modulo:
- "saiu" (gasto do mes): debito/pix/outros em conta corrente pela data da
  transacao + faturas de cartao pela data de fechamento (a mesma regra do card
  "Despesas do mes" do Dashboard atual).
- "dia a dia" (gasto variavel): despesas que nao vieram de recorrente nem de
  parcela, pela data da compra (inclui compras no cartao). E' o que mede o ritmo.
"""

import datetime as dt
from calendar import monthrange
from dataclasses import dataclass
from decimal import Decimal
from typing import Optional

from app.services.finance_service import add_months

ZERO = Decimal("0")


@dataclass(frozen=True)
class Movement:
    """Uma transacao ja em reais, so' com o que as contas precisam."""

    date: dt.date
    type: str  # "income" | "expense"
    amount: Decimal
    category_id: Optional[str] = None
    counts_in_checking: bool = False  # entra no "saiu"/"entrou" pela data (conta corrente, fora do cartao)
    is_variable: bool = False  # despesa do dia a dia (sem recorrente nem parcela)


@dataclass(frozen=True)
class InvoiceTotal:
    """Total de uma fatura (em reais) na data em que ela fecha."""

    closing_date: dt.date
    amount: Decimal


def month_bounds(year: int, month: int):
    return dt.date(year, month, 1), dt.date(year, month, monthrange(year, month)[1])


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


def variable_by_day(movements, start: dt.date, end: dt.date):
    """{data: gasto do dia a dia} entre start e end."""
    by_day = {}
    for m in movements:
        if m.type == "expense" and m.is_variable and start <= m.date <= end:
            by_day[m.date] = by_day.get(m.date, ZERO) + m.amount
    return by_day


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


def daily_pace(by_day, days: int) -> Decimal:
    """Media por dia do dia a dia em `days` dias (0 se nenhum dia passou)."""
    if days <= 0:
        return ZERO
    return sum(by_day.values(), ZERO) / days


def pct_change(current: Decimal, previous: Decimal):
    if previous == 0:
        return None
    return float((current - previous) / previous * 100)


def forecast_leftover(income: Decimal, spent: Decimal, scheduled: Decimal, pace: Decimal, remaining_days: int) -> Decimal:
    """Sobra no fim do mes: a renda prevista (o que entrou e o que ainda entra),
    menos o que ja saiu, o que esta programado e o dia a dia dos dias que faltam
    no ritmo dado."""
    return income - spent - scheduled - pace * remaining_days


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


def occurrences_between(first_date: dt.date, frequency: str, last_date, after: dt.date, until: dt.date):
    """Datas de um recorrente depois de `after` e ate `until` (inclusive), com a
    mesma regra de passo de routes/recurring.py (_generate_occurrences): parte da
    data de inicio e anda de mes em mes, de semana em semana ou de ano em ano."""
    steps = {
        "monthly": lambda d: add_months(d, 1),
        "weekly": lambda d: d + dt.timedelta(days=7),
        "yearly": lambda d: add_months(d, 12),
    }
    step = steps.get(frequency)
    if step is None:
        return []
    stop = min(until, last_date) if last_date else until
    dates = []
    current = first_date
    while current <= stop:
        if current > after:
            dates.append(current)
        current = step(current)
    return dates
