import datetime as dt
from calendar import monthrange
from decimal import Decimal

from flask import Blueprint, g, request

from app.extensions import db
from app.auth_decorator import login_required
from app.models import Account, Bank, Category, CreditCard, CreditCardInvoice, RecurringTransaction, Transaction
from app.services.finance_service import add_months, invoice_month_for_date
from app.services.quotes_service import convert_to_brl, get_brl_rates

dashboard_bp = Blueprint("dashboard", __name__)


def _month_bounds(year: int, month: int):
    start = dt.date(year, month, 1)
    end = dt.date(year, month, monthrange(year, month)[1])
    return start, end


def _scheduled_recurring_expenses(user_id, start, end):
    """Recorrentes manuais (sem debito automatico) ainda nao pagos que vencem no periodo."""
    return (
        RecurringTransaction.query.filter(
            RecurringTransaction.user_id == user_id,
            RecurringTransaction.type == "expense",
            RecurringTransaction.active.is_(True),
            RecurringTransaction.auto_debit.is_(False),
            RecurringTransaction.paid_at.is_(None),
            RecurringTransaction.current_due_date >= start,
            RecurringTransaction.current_due_date <= end,
        )
        .order_by(RecurringTransaction.current_due_date.asc())
        .all()
    )


def _upcoming_credit_recurring_expenses(user_id, start, end):
    """Recorrentes no cartao que ainda vao acontecer (depois de hoje) e caem numa
    fatura que fecha no periodo. So' viram lancamento quando a data chega, entao
    ainda nao estao no total da fatura. Lista de (recorrente, data)."""
    today = dt.date.today()
    step = {
        "monthly": lambda d: add_months(d, 1),
        "weekly": lambda d: d + dt.timedelta(days=7),
        "yearly": lambda d: add_months(d, 12),
    }
    recurrings = RecurringTransaction.query.filter(
        RecurringTransaction.user_id == user_id,
        RecurringTransaction.type == "expense",
        RecurringTransaction.active.is_(True),
        RecurringTransaction.payment_method == "credit",
    ).all()
    result = []
    for r in recurrings:
        card = r.account.credit_card
        nxt = step.get(r.frequency)
        if card is None or nxt is None:
            continue
        current = r.start_date
        while current <= end:
            if r.end_date and current > r.end_date:
                break
            if current > today and start <= invoice_month_for_date(card, current) <= end:
                result.append((r, current))
            current = nxt(current)
    return sorted(result, key=lambda item: item[1])


@dashboard_bp.get("/spending-by-category")
@login_required
def spending_by_category():
    today = dt.date.today()
    year = int(request.args.get("year", today.year))
    month = int(request.args.get("month", today.month))
    start, end = _month_bounds(year, month)

    rows = (
        db.session.query(Category, db.func.coalesce(db.func.sum(Transaction.amount), 0))
        .join(Transaction, Transaction.category_id == Category.id)
        .filter(
            Transaction.user_id == g.current_user.id,
            Transaction.type == "expense",
            Transaction.status == "confirmed",
            Transaction.date >= start,
            Transaction.date <= end,
            Transaction.is_invoice_payment.is_(False),
            Transaction.is_transfer.is_(False),
        )
        .group_by(Category.id)
        .order_by(db.func.sum(Transaction.amount).desc())
        .all()
    )
    return {
        "categories": [
            {**cat.to_dict(), "total": float(total)} for cat, total in rows
        ]
    }


@dashboard_bp.get("/expense-breakdown")
@login_required
def expense_breakdown():
    """Composicao de 'Despesas do mes': debito/pix item a item, faturas de cartao agregadas
    (fecham no periodo) e gastos programados (recorrentes manuais ainda nao pagos no periodo
    e recorrentes no cartao que ainda vao cair numa fatura que fecha no periodo)."""
    today = dt.date.today()
    year = int(request.args.get("year", today.year))
    month = int(request.args.get("month", today.month))
    start, end = _month_bounds(year, month)
    fx_rates, _ = get_brl_rates()

    debit_txs = (
        Transaction.query.join(Account, Account.id == Transaction.account_id)
        .filter(
            Transaction.user_id == g.current_user.id,
            Transaction.type == "expense",
            Transaction.date >= start,
            Transaction.date <= end,
            Transaction.status == "confirmed",
            Transaction.is_invoice_payment.is_(False),
            Transaction.is_transfer.is_(False),
            Account.type == "checking",
            Transaction.payment_method != "credit",
        )
        .order_by(Transaction.date.desc())
        .all()
    )

    invoices = (
        CreditCardInvoice.query.join(CreditCard, CreditCard.id == CreditCardInvoice.credit_card_id)
        .join(Account, Account.id == CreditCard.account_id)
        .join(Bank, Bank.id == Account.bank_id)
        .filter(
            Account.user_id == g.current_user.id,
            CreditCardInvoice.closing_date >= start,
            CreditCardInvoice.closing_date <= end,
            CreditCardInvoice.total_amount > 0,
        )
        .order_by(CreditCardInvoice.closing_date.desc())
        .all()
    )
    invoice_items = []
    for invoice in invoices:
        card = invoice.credit_card
        invoice_items.append(
            {
                "id": str(invoice.id),
                "bank_name": card.account.bank.name,
                "bank_color": card.account.bank.color_hex,
                "closing_date": invoice.closing_date.isoformat(),
                "due_date": invoice.due_date.isoformat(),
                "total_amount": float(invoice.total_amount),
                "currency": card.account.currency,
                "amount_brl": float(convert_to_brl(invoice.total_amount, card.account.currency, fx_rates)),
                "status": invoice.status,
            }
        )

    scheduled = _scheduled_recurring_expenses(g.current_user.id, start, end)
    scheduled_items = [
        {
            "id": str(r.id),
            "description": r.description,
            "amount": float(r.amount),
            "currency": r.account.currency,
            "amount_brl": float(convert_to_brl(r.amount, r.account.currency, fx_rates)),
            "due_date": r.current_due_date.isoformat(),
            "category": r.category.to_dict() if r.category else None,
        }
        for r in scheduled
    ] + [
        {
            "id": f"{r.id}-{date.isoformat()}",
            "description": r.description,
            "amount": float(r.amount),
            "currency": r.account.currency,
            "amount_brl": float(convert_to_brl(r.amount, r.account.currency, fx_rates)),
            "due_date": date.isoformat(),
            "category": r.category.to_dict() if r.category else None,
        }
        for r, date in _upcoming_credit_recurring_expenses(g.current_user.id, start, end)
    ]

    transaction_items = []
    for t in debit_txs:
        data = t.to_dict()
        data["currency"] = t.account.currency
        data["amount_brl"] = float(convert_to_brl(t.amount, t.account.currency, fx_rates))
        transaction_items.append(data)

    return {
        "transactions": transaction_items,
        "invoices": invoice_items,
        "scheduled": scheduled_items,
    }


@dashboard_bp.get("/balance-by-bank")
@login_required
def balance_by_bank():
    banks = Bank.query.filter_by(user_id=g.current_user.id, archived=False).all()
    fx_rates, _ = get_brl_rates()
    result = []
    for bank in banks:
        checking_accounts = [a for a in bank.accounts if a.type == "checking" and not a.archived]
        if not checking_accounts:
            continue
        by_currency = {}
        for a in checking_accounts:
            by_currency[a.currency] = by_currency.get(a.currency, Decimal("0")) + a.balance
        balance_brl = sum(
            (convert_to_brl(total, currency, fx_rates) for currency, total in by_currency.items()),
            Decimal("0"),
        )
        result.append(
            {
                "bank": bank.to_dict(),
                "balance_brl": float(balance_brl),
                "balances": [
                    {"currency": currency, "balance": float(total)} for currency, total in by_currency.items()
                ],
            }
        )
    return {"banks": result}

