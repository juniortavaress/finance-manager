"""Dashboard (/ no app): tudo o que a tela precisa num GET so'.

GET /api/dashboard/insights?year=&month=
GET /api/dashboard/insights/year?year=     (visao anual)

As contas ficam em services/dashboard_insights_service.py; aqui so' se busca
no banco, converte para reais e monta a resposta. Os detalhes (modais) usam os
endpoints /dashboard/expense-breakdown, /dashboard/balance-by-bank e /transactions.
"""

import datetime as dt
from decimal import Decimal

from flask import Blueprint, g, request

from app.core.auth_decorator import login_required
from app.core.extensions import db
from app.models import Account, Bank, Category, CreditCard, CreditCardInvoice, Transaction
from app.services.reports import dashboard_insights_service as svc
from app.services.accounts.recurring_service import (
    active_recurrings,
    manual_due,
    upcoming_auto,
    upcoming_on_credit,
)
from app.services.market.quotes_service import convert_to_brl, get_brl_rates
from app.services.accounts.finance_service import month_bounds

dashboard_insights_bp = Blueprint("dashboard_insights", __name__)

HISTORY_MONTHS = 12  # grafico "quanto sobra por mes"
CATEGORY_AVG_MONTHS = 3  # media das categorias


def _money(value):
    return round(float(value), 2)


def _load_movements(user_id, start, end, fx_rates):
    rows = (
        db.session.query(
            Transaction.date,
            Transaction.type,
            Transaction.amount,
            Transaction.payment_method,
            Transaction.category_id,
            Transaction.recurring_transaction_id,
            Transaction.installment_plan_id,
            Account.type,
            Account.currency,
        )
        .join(Account, Account.id == Transaction.account_id)
        .filter(
            Transaction.user_id == user_id,
            Transaction.date >= start,
            Transaction.date <= end,
            Transaction.status == "confirmed",
            Transaction.is_invoice_payment.is_(False),
            Transaction.is_transfer.is_(False),
            Account.type != "investment",
        )
        .all()
    )
    return [
        svc.Movement(
            date=date,
            type=tx_type,
            amount=convert_to_brl(amount, currency, fx_rates),
            category_id=str(category_id) if category_id else None,
            counts_in_checking=account_type == "checking" and method != "credit",
        )
        for date, tx_type, amount, method, category_id, recurring_id, plan_id, account_type, currency in rows
    ]


def _load_invoices(user_id, start, end, fx_rates):
    """Total de cada fatura que fecha no periodo, sem filtro de status: o total
    inclui parcelas agendadas."""
    rows = (
        db.session.query(
            CreditCardInvoice.id,
            CreditCardInvoice.closing_date,
            Bank.name,
            Account.currency,
            db.func.coalesce(db.func.sum(Transaction.amount), 0),
        )
        .join(Transaction, Transaction.credit_card_invoice_id == CreditCardInvoice.id)
        .join(CreditCard, CreditCard.id == CreditCardInvoice.credit_card_id)
        .join(Account, Account.id == CreditCard.account_id)
        .join(Bank, Bank.id == Account.bank_id)
        .filter(
            Transaction.user_id == user_id,
            Transaction.type == "expense",
            Transaction.payment_method == "credit",
            CreditCardInvoice.closing_date >= start,
            CreditCardInvoice.closing_date <= end,
        )
        .group_by(CreditCardInvoice.id, CreditCardInvoice.closing_date, Bank.name, Account.currency)
        .all()
    )
    return [
        {
            "id": str(invoice_id),
            "closing_date": closing_date,
            "bank_name": bank_name,
            "amount": convert_to_brl(total, currency, fx_rates),
        }
        for invoice_id, closing_date, bank_name, currency, total in rows
    ]


def _invested_by_month(user_id, start, end, fx_rates):
    """{(ano, mes): aportes liquidos} nas contas de investimento, a mesma regra do
    "aportado" da Carteira (routes/investments/summary.py): toda transferencia que entra
    (aporte) ou sai (resgate) de uma conta de investimento, fora as de compra,
    venda e provento. Nao depende do par da transferencia estar ligado."""
    rows = (
        db.session.query(Transaction.date, Transaction.type, Transaction.amount, Transaction.exchange_rate, Account.currency)
        .join(Account, Account.id == Transaction.account_id)
        .filter(
            Transaction.user_id == user_id,
            Transaction.is_transfer.is_(True),
            Transaction.status == "confirmed",
            Transaction.date >= start,
            Transaction.date <= end,
            Account.type == "investment",
            ~Transaction.description.startswith("Compra "),
            ~Transaction.description.startswith("Venda "),
            ~Transaction.description.startswith("Provento "),
        )
        .all()
    )
    totals = {}
    for date, tx_type, amount, exchange_rate, currency in rows:
        signed = amount if tx_type == "income" else -amount
        if currency != "BRL":
            # exchange_rate = unidades da moeda por 1 BRL (custo real); sem ele, cambio atual.
            signed = signed / exchange_rate if exchange_rate else convert_to_brl(signed, currency, fx_rates)
        key = (date.year, date.month)
        totals[key] = totals.get(key, Decimal("0")) + signed
    return totals


def _history_row(movements, invoice_totals, invested, year, month, today):
    """Um mes do grafico "quanto sobra por mes": o que entrou, saiu (ate hoje) e foi investido."""
    start, end = month_bounds(year, month)
    spent = svc.spent_by_day(movements, invoice_totals, start, min(end, today))
    return {
        "year": year,
        "month": month,
        "income": _money(svc.income_total(movements, start, end)),
        "expense": _money(sum(spent.values(), Decimal("0"))),
        "invested": _money(invested.get((year, month), 0)),
    }


def _recurring_item(r, date, fx_rates):
    return {
        "kind": "recurring",
        "description": r.description,
        "date": date.isoformat(),
        "amount": _money(convert_to_brl(r.amount, r.account.currency, fx_rates)),
        "category": r.category.to_dict() if r.category else None,
    }


def _scheduled_income(recurrings, start, end, today, fx_rates):
    """Receitas que ainda entram no mes: recorrentes manuais nao recebidas que vencem
    no mes (mesma regra das despesas programadas) e recorrentes automaticas futuras."""
    items = [_recurring_item(r, r.current_due_date, fx_rates) for r in manual_due(recurrings, "income", start, end)]
    items += [_recurring_item(r, date, fx_rates) for r, date in upcoming_auto(recurrings, "income", start, end, today)]
    return sorted(items, key=lambda i: i["date"])


def _scheduled_items(recurrings, start, end, today, invoices, fx_rates):
    """O que ainda vai sair no mes: recorrentes manuais nao pagas, recorrentes no
    cartao que ainda vao cair numa fatura do mes, recorrentes automaticas que ainda
    nao chegaram e faturas que fecham depois de hoje."""
    items = [_recurring_item(r, r.current_due_date, fx_rates) for r in manual_due(recurrings, "expense", start, end)]
    items += [_recurring_item(r, date, fx_rates) for r, date in upcoming_on_credit(recurrings, start, end, today)]
    items += [_recurring_item(r, date, fx_rates) for r, date in upcoming_auto(recurrings, "expense", start, end, today)]
    items += [
        {
            "kind": "invoice",
            "description": f"Fatura {inv['bank_name']}",
            "date": inv["closing_date"].isoformat(),
            "amount": _money(inv["amount"]),
            "category": None,
        }
        for inv in invoices
        if today < inv["closing_date"] <= end and inv["amount"] > 0
    ]
    return sorted(items, key=lambda i: i["date"])


@dashboard_insights_bp.get("")
@login_required
def insights():
    user_id = g.current_user.id
    today = dt.date.today()
    year = int(request.args.get("year", today.year))
    month = int(request.args.get("month", today.month))

    start, end = month_bounds(year, month)
    prev_start, prev_end = month_bounds(*svc.shift_month(year, month, -1))
    days_in_month = end.day
    elapsed = svc.elapsed_days(year, month, today)
    is_current = start <= today <= end
    # Ultimo dia que ja aconteceu dentro do mes escolhido.
    last_day = start + dt.timedelta(days=max(elapsed, 1) - 1)

    history_start = month_bounds(*svc.shift_month(year, month, -(HISTORY_MONTHS - 1)))[0]
    window_start = min(history_start, month_bounds(*svc.shift_month(year, month, -CATEGORY_AVG_MONTHS))[0])
    window_end = end

    fx_rates, _ = get_brl_rates()
    movements = _load_movements(user_id, window_start, window_end, fx_rates)
    invoices = _load_invoices(user_id, window_start, window_end, fx_rates)
    invoice_totals = [svc.InvoiceTotal(i["closing_date"], i["amount"]) for i in invoices]

    # ---------- saldo atual das contas correntes (o de hoje, qualquer que seja o mes)
    checking = Account.query.filter_by(user_id=user_id, type="checking", archived=False).all()
    balance = sum((convert_to_brl(a.balance, a.currency, fx_rates) for a in checking), Decimal("0"))

    # ---------- o mes: entrou, saiu ate hoje e programado
    income = svc.income_total(movements, start, end)
    spent_daily = svc.spent_by_day(movements, invoice_totals, start, last_day if elapsed else start - dt.timedelta(days=1))
    spent_curve = svc.cumulative(spent_daily, start, elapsed)
    spent = spent_curve[-1] if spent_curve else Decimal("0")

    prev_spent_curve = svc.cumulative(
        svc.spent_by_day(movements, invoice_totals, prev_start, prev_end), prev_start, prev_end.day
    )
    prev_same_day = prev_spent_curve[min(elapsed, prev_end.day) - 1] if elapsed else Decimal("0")

    month_invoices = [i for i in invoices if start <= i["closing_date"] <= end]
    recurrings = active_recurrings(user_id) if is_current else []
    scheduled = _scheduled_items(recurrings, start, end, today, month_invoices, fx_rates) if is_current else []
    scheduled_total = sum((Decimal(str(s["amount"])) for s in scheduled), Decimal("0"))
    income_scheduled = _scheduled_income(recurrings, start, end, today, fx_rates) if is_current else []
    income_scheduled_total = sum((Decimal(str(s["amount"])) for s in income_scheduled), Decimal("0"))
    projected_income = income + income_scheduled_total

    # ---------- categorias: o mes contra a media dos 3 anteriores
    cat_totals = svc.category_totals(movements, start, end)
    cat_avgs = svc.category_averages(movements, year, month, CATEGORY_AVG_MONTHS)
    cat_ids = [cid for cid, total in cat_totals.items() if total > 0]
    cats_by_id = {str(c.id): c for c in Category.query.filter(Category.id.in_(cat_ids)).all()} if cat_ids else {}
    categories = sorted(
        (
            {
                **cats_by_id[cid].to_dict(),
                "total": _money(cat_totals[cid]),
                "average": _money(cat_avgs.get(cid, 0)),
            }
            for cid in cat_ids
            if cid in cats_by_id
        ),
        key=lambda c: c["total"],
        reverse=True,
    )

    # ---------- gasto por dia (todas as despesas ja lancadas), todos os dias do mes
    heat_values = svc.expenses_by_day(movements, start, end)
    heatmap = []
    day = start
    while day <= end:
        heatmap.append(
            {"date": day.isoformat(), "amount": None if day > today else _money(heat_values.get(day, 0))}
        )
        day += dt.timedelta(days=1)

    # ---------- quanto sobra por mes (12 meses ate o escolhido)
    invested = _invested_by_month(user_id, history_start, end, fx_rates)
    history = []
    for back in range(HISTORY_MONTHS - 1, -1, -1):
        y, m = svc.shift_month(year, month, -back)
        history.append(_history_row(movements, invoice_totals, invested, y, m, today))

    return {
        "period": {
            "year": year,
            "month": month,
            "days_in_month": days_in_month,
            "elapsed_days": elapsed,
            "is_current": is_current,
        },
        "balance": _money(balance),
        "income": _money(income),
        "income_previous": _money(svc.income_total(movements, prev_start, prev_end)),
        "income_scheduled": income_scheduled,
        "income_scheduled_total": _money(income_scheduled_total),
        "projected_income": _money(projected_income),
        "spent": _money(spent),
        "spent_previous_same_day": _money(prev_same_day),
        "spent_change_pct": svc.pct_change(spent, prev_same_day),
        "scheduled": scheduled,
        "scheduled_total": _money(scheduled_total),
        "projected_spent": _money(spent + scheduled_total),
        # Sem estimar o dia a dia: so' o que ja entrou/saiu e o que esta programado.
        "leftover_forecast": _money(svc.forecast_leftover(projected_income, spent, scheduled_total)),
        "cumulative": {
            "current": [_money(v) for v in spent_curve],
            "previous": [_money(v) for v in prev_spent_curve],
        },
        "categories": categories,
        "heatmap": heatmap,
        "history": history,
    }


@dashboard_insights_bp.get("/year")
@login_required
def year_insights():
    """O ano mes a mes e a comparacao com o ano anterior. No ano atual, os totais
    do ano anterior vao so' ate o mesmo dia, para comparar periodos iguais."""
    user_id = g.current_user.id
    today = dt.date.today()
    year = int(request.args.get("year", today.year))
    start, end = dt.date(year, 1, 1), dt.date(year, 12, 31)
    prev_start, prev_end = dt.date(year - 1, 1, 1), dt.date(year - 1, 12, 31)
    prev_until = svc.same_period_last_year(year, today)

    fx_rates, _ = get_brl_rates()
    movements = _load_movements(user_id, prev_start, end, fx_rates)
    invoices = _load_invoices(user_id, prev_start, end, fx_rates)
    invoice_totals = [svc.InvoiceTotal(i["closing_date"], i["amount"]) for i in invoices]
    invested = _invested_by_month(user_id, prev_start, end, fx_rates)

    def rows(y):
        return [
            _history_row(movements, invoice_totals, invested, y, m, today)
            for m in range(1, 13)
            if dt.date(y, m, 1) <= today
        ]

    has_previous = any(m.date <= prev_end for m in movements) or any(i.closing_date <= prev_end for i in invoice_totals)
    previous = None
    if has_previous:
        previous = {
            "income": _money(svc.income_total(movements, prev_start, prev_until)),
            "expense": _money(
                sum(svc.spent_by_day(movements, invoice_totals, prev_start, prev_until).values(), Decimal("0"))
            ),
            "invested": _money(sum(_invested_by_month(user_id, prev_start, prev_until, fx_rates).values(), Decimal("0"))),
        }

    totals = svc.category_totals(movements, start, min(end, today))
    prev_totals = svc.category_totals(movements, prev_start, prev_until)
    cat_ids = [cid for cid, total in totals.items() if total > 0]
    cats = Category.query.filter(Category.id.in_(cat_ids)).all() if cat_ids else []
    categories = [
        {**c.to_dict(), "total": _money(totals[str(c.id)]), "previous": _money(prev_totals.get(str(c.id), 0))}
        for c in cats
    ]

    return {
        "year": year,
        "is_current": year == today.year,
        "months": rows(year),
        "previous": previous,
        "previous_months": rows(year - 1) if has_previous else [],
        "categories": sorted(categories, key=lambda c: c["total"], reverse=True),
    }
