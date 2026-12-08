import datetime as dt
from calendar import monthrange
from decimal import Decimal

from flask import Blueprint, g, request

from app.extensions import db
from app.auth_decorator import login_required
from app.models import Account, Bank, Category, CreditCard, CreditCardInvoice, RecurringTransaction, Transaction
from app.services.finance_service import add_months, invoice_month_for_date
from app.services.quotes_service import convert_to_brl, get_brl_rates

INVESTMENT_ACCOUNT_TYPE = "investment"

dashboard_bp = Blueprint("dashboard", __name__)


def _month_bounds(year: int, month: int):
    start = dt.date(year, month, 1)
    end = dt.date(year, month, monthrange(year, month)[1])
    return start, end


def _outstanding_invoices(user_id):
    cards = (
        CreditCard.query.join(Account, Account.id == CreditCard.account_id)
        .filter(Account.user_id == user_id, Account.archived.is_(False))
        .all()
    )
    if not cards:
        return [], {}
    unpaid_invoices = CreditCardInvoice.query.filter(
        CreditCardInvoice.credit_card_id.in_([c.id for c in cards]),
        CreditCardInvoice.status.in_(("open", "closed")),
        CreditCardInvoice.total_amount > CreditCardInvoice.paid_amount,
    ).all()
    card_by_id = {c.id: c for c in cards}
    return unpaid_invoices, card_by_id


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


@dashboard_bp.get("/summary")
@login_required
def summary():
    today = dt.date.today()
    year = int(request.args.get("year", today.year))
    month = int(request.args.get("month", today.month))
    start, end = _month_bounds(year, month)
    prev_year, prev_month0 = divmod(year * 12 + (month - 1) - 1, 12)
    prev_start, prev_end = _month_bounds(prev_year, prev_month0 + 1)

    accounts = Account.query.filter_by(user_id=g.current_user.id, archived=False).all()
    fx_rates, _ = get_brl_rates()
    saldo_total = sum(
        (convert_to_brl(a.balance, a.currency, fx_rates) for a in accounts if a.type == "checking"),
        Decimal("0"),
    )

    def period_totals(d_start, d_end):
        rows = (
            db.session.query(Transaction.type, Account.currency, db.func.coalesce(db.func.sum(Transaction.amount), 0))
            .join(Account, Account.id == Transaction.account_id)
            .filter(
                Transaction.user_id == g.current_user.id,
                Transaction.date >= d_start,
                Transaction.date <= d_end,
                Transaction.status == "confirmed",
                Transaction.is_invoice_payment.is_(False),
                Transaction.is_transfer.is_(False),
                Account.type == "checking",
                Transaction.payment_method != "credit",
            )
            .group_by(Transaction.type, Account.currency)
            .all()
        )
        totals = {"income": Decimal("0"), "expense": Decimal("0")}
        for t, currency, v in rows:
            totals[t] += convert_to_brl(v, currency, fx_rates)

        credit_rows = (
            db.session.query(Account.currency, db.func.coalesce(db.func.sum(Transaction.amount), 0))
            .join(Account, Account.id == Transaction.account_id)
            .join(CreditCardInvoice, CreditCardInvoice.id == Transaction.credit_card_invoice_id)
            .filter(
                Transaction.user_id == g.current_user.id,
                Transaction.type == "expense",
                # Sem filtro de status: o valor da fatura (invoice.total_amount, usado no
                # detalhe do card) inclui parcelas ainda agendadas dentro dela.
                Transaction.payment_method == "credit",
                CreditCardInvoice.closing_date >= d_start,
                CreditCardInvoice.closing_date <= d_end,
            )
            .group_by(Account.currency)
            .all()
        )
        for currency, v in credit_rows:
            totals["expense"] += convert_to_brl(v, currency, fx_rates)
        return totals

    current = period_totals(start, end)
    previous = period_totals(prev_start, prev_end)

    # Mesma definicao de "programados" usada no detalhe do card (expense_breakdown),
    # para o projetado do card bater com o total do modal.
    scheduled_expense = sum(
        (
            convert_to_brl(r.amount, r.account.currency, fx_rates)
            for r in _scheduled_recurring_expenses(g.current_user.id, start, end)
        ),
        Decimal("0"),
    ) + sum(
        (
            convert_to_brl(r.amount, r.account.currency, fx_rates)
            for r, _ in _upcoming_credit_recurring_expenses(g.current_user.id, start, end)
        ),
        Decimal("0"),
    )
    despesas_projetado = current["expense"] + scheduled_expense

    income_count = (
        Transaction.query.join(Account, Account.id == Transaction.account_id).filter(
            Transaction.user_id == g.current_user.id,
            Transaction.type == "income",
            Transaction.date >= start,
            Transaction.date <= end,
            Transaction.status == "confirmed",
            Transaction.is_invoice_payment.is_(False),
            Transaction.is_transfer.is_(False),
            Account.type == "checking",
        ).count()
    )

    outstanding_invoices, _ = _outstanding_invoices(g.current_user.id)
    faturas_abertas_total = sum((i.total_amount - i.paid_amount for i in outstanding_invoices), Decimal("0"))

    def pct_change(curr, prev):
        if prev == 0:
            return None
        return float((curr - prev) / prev * 100)

    return {
        "saldo_total": float(saldo_total),
        "receitas_mes": float(current["income"]),
        "receitas_mes_qtd": income_count,
        "despesas_mes": float(current["expense"]),
        "despesas_variacao_pct": pct_change(current["expense"], previous["expense"]),
        "despesas_projetado": float(despesas_projetado),
        "saldo_variacao_pct": None,
        "faturas_abertas_total": float(faturas_abertas_total),
        "faturas_abertas_qtd": len(outstanding_invoices),
    }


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


def _first_transaction_date(user_id):
    return db.session.query(db.func.min(Transaction.date)).filter(Transaction.user_id == user_id).scalar()


def _empty_period_totals():
    return {"income": Decimal("0"), "expense": Decimal("0"), "investment": Decimal("0")}


@dashboard_bp.get("/income-vs-expense")
@login_required
def income_vs_expense():
    granularity = request.args.get("granularity", "monthly")
    if granularity not in ("monthly", "yearly"):
        granularity = "monthly"
    today = dt.date.today()
    earliest = _first_transaction_date(g.current_user.id)
    start_date = earliest or today

    rows = (
        db.session.query(
            db.func.extract("year", Transaction.date),
            db.func.extract("month", Transaction.date),
            Transaction.type,
            db.func.coalesce(db.func.sum(Transaction.amount), 0),
        )
        .join(Account, Account.id == Transaction.account_id)
        .filter(
            Transaction.user_id == g.current_user.id,
            Transaction.date >= start_date,
            Transaction.status == "confirmed",
            Transaction.is_invoice_payment.is_(False),
            Transaction.is_transfer.is_(False),
            Account.type == "checking",
            Transaction.payment_method != "credit",
        )
        .group_by(
            db.func.extract("year", Transaction.date),
            db.func.extract("month", Transaction.date),
            Transaction.type,
        )
        .all()
    )

    credit_rows = (
        db.session.query(
            db.func.extract("year", CreditCardInvoice.closing_date),
            db.func.extract("month", CreditCardInvoice.closing_date),
            db.func.coalesce(db.func.sum(Transaction.amount), 0),
        )
        .join(CreditCardInvoice, CreditCardInvoice.id == Transaction.credit_card_invoice_id)
        .filter(
            Transaction.user_id == g.current_user.id,
            Transaction.type == "expense",
            Transaction.status == "confirmed",
            Transaction.payment_method == "credit",
            CreditCardInvoice.closing_date >= start_date,
        )
        .group_by(
            db.func.extract("year", CreditCardInvoice.closing_date),
            db.func.extract("month", CreditCardInvoice.closing_date),
        )
        .all()
    )

    TransferPair = db.aliased(Transaction)
    investment_rows = (
        db.session.query(
            db.func.extract("year", Transaction.date),
            db.func.extract("month", Transaction.date),
            db.func.coalesce(db.func.sum(Transaction.amount), 0),
        )
        .join(TransferPair, TransferPair.id == Transaction.transfer_pair_id)
        .join(Account, Account.id == TransferPair.account_id)
        .filter(
            Transaction.user_id == g.current_user.id,
            Transaction.type == "expense",
            Transaction.is_transfer.is_(True),
            Transaction.status == "confirmed",
            Transaction.date >= start_date,
            Account.type == INVESTMENT_ACCOUNT_TYPE,
        )
        .group_by(
            db.func.extract("year", Transaction.date),
            db.func.extract("month", Transaction.date),
        )
        .all()
    )

    if granularity == "yearly":
        totals = {}
        for y, _m, t, v in rows:
            totals.setdefault(int(y), _empty_period_totals())[t] += v
        for y, _m, v in credit_rows:
            totals.setdefault(int(y), _empty_period_totals())["expense"] += v
        for y, _m, v in investment_rows:
            totals.setdefault(int(y), _empty_period_totals())["investment"] += v
        years = list(range(start_date.year, today.year + 1))
        result = [
            {
                "year": year,
                "income": float(totals.get(year, {}).get("income", Decimal("0"))),
                "expense": float(totals.get(year, {}).get("expense", Decimal("0"))),
                "investment": float(totals.get(year, {}).get("investment", Decimal("0"))),
            }
            for year in years
        ]
        return {"periods": result, "granularity": "yearly"}

    totals = {}
    for y, m, t, v in rows:
        totals.setdefault((int(y), int(m)), _empty_period_totals())[t] = v
    for y, m, v in credit_rows:
        totals.setdefault((int(y), int(m)), _empty_period_totals())["expense"] += v
    for y, m, v in investment_rows:
        totals.setdefault((int(y), int(m)), _empty_period_totals())["investment"] += v
    start_cursor = dt.date(start_date.year, start_date.month, 1)
    total_months = (today.year - start_cursor.year) * 12 + (today.month - start_cursor.month) + 1
    periods = [add_months(start_cursor, i) for i in range(total_months)]
    result = [
        {
            "year": period.year,
            "month": period.month,
            "income": float(totals.get((period.year, period.month), {}).get("income", Decimal("0"))),
            "expense": float(totals.get((period.year, period.month), {}).get("expense", Decimal("0"))),
            "investment": float(totals.get((period.year, period.month), {}).get("investment", Decimal("0"))),
        }
        for period in periods
    ]
    return {"periods": result, "granularity": "monthly"}


@dashboard_bp.get("/balance-evolution")
@login_required
def balance_evolution():
    granularity = request.args.get("granularity", "monthly")
    if granularity not in ("monthly", "yearly"):
        granularity = "monthly"
    today = dt.date.today()
    accounts = Account.query.filter_by(user_id=g.current_user.id, type="checking").all()

    earliest_tx = _first_transaction_date(g.current_user.id)
    candidates = [a.opening_balance_date for a in accounts if a.opening_balance_date] + (
        [earliest_tx] if earliest_tx else []
    )
    start_date = min(candidates) if candidates else today

    if granularity == "yearly":
        period_ends = [dt.date(year, 12, 31) for year in range(start_date.year, today.year + 1)]
    else:
        start_cursor = dt.date(start_date.year, start_date.month, 1)
        total_months = (today.year - start_cursor.year) * 12 + (today.month - start_cursor.month) + 1
        month_periods = [add_months(start_cursor, i) for i in range(total_months)]
        period_ends = [_month_bounds(p.year, p.month)[1] for p in month_periods]

    fx_rates, _ = get_brl_rates()
    balance_by_end = {end: Decimal("0") for end in period_ends}
    # UMA query para todas as contas (so' as colunas necessarias), em vez de
    # carregar as transacoes inteiras conta a conta.
    txs_by_account = {}
    if accounts:
        for account_id, tx_date, tx_type, amount in (
            db.session.query(Transaction.account_id, Transaction.date, Transaction.type, Transaction.amount)
            .filter(
                Transaction.account_id.in_([a.id for a in accounts]),
                Transaction.payment_method != "credit",
                Transaction.status == "confirmed",
            )
            .order_by(Transaction.date.asc())
            .all()
        ):
            txs_by_account.setdefault(account_id, []).append((tx_date, tx_type, amount))

    for account in accounts:
        txs = txs_by_account.get(account.id, [])
        running = account.opening_balance
        tx_idx = 0
        for end in period_ends:
            while tx_idx < len(txs) and txs[tx_idx][0] <= end:
                _, tx_type, amount = txs[tx_idx]
                running += amount if tx_type == "income" else -amount
                tx_idx += 1
            balance_by_end[end] += convert_to_brl(running, account.currency, fx_rates)

    if granularity == "yearly":
        result = [
            {"year": end.year, "balance": float(balance_by_end[end])} for end in period_ends
        ]
    else:
        result = [
            {"year": end.year, "month": end.month, "balance": float(balance_by_end[end])} for end in period_ends
        ]
    return {"periods": result, "granularity": granularity}


@dashboard_bp.get("/period-invoices")
@login_required
def period_invoices():
    today = dt.date.today()
    invoices, card_by_id = _outstanding_invoices(g.current_user.id)
    invoices = sorted(invoices, key=lambda i: i.due_date)
    result = []
    for invoice in invoices:
        card = card_by_id[invoice.credit_card_id]
        data = invoice.to_dict()
        data["bank_name"] = card.account.bank.name
        data["bank_color"] = card.account.bank.color_hex
        result.append(data)
    return {"invoices": result}


@dashboard_bp.get("/upcoming-invoices")
@login_required
def upcoming_invoices():
    cards = (
        CreditCard.query.join(Account, Account.id == CreditCard.account_id)
        .join(Bank, Bank.id == Account.bank_id)
        .filter(Account.user_id == g.current_user.id, Account.archived.is_(False), Bank.archived.is_(False))
        .all()
    )
    invoices = []
    for card in cards:
        pending = (
            CreditCardInvoice.query.filter(
                CreditCardInvoice.credit_card_id == card.id,
                CreditCardInvoice.status.in_(("open", "closed")),
                CreditCardInvoice.total_amount > CreditCardInvoice.paid_amount,
            )
            .order_by(CreditCardInvoice.due_date.asc())
            .all()
        )
        for invoice in pending:
            data = invoice.to_dict()
            data["bank_name"] = card.account.bank.name
            data["bank_color"] = card.account.bank.color_hex
            data["card_id"] = str(card.id)
            invoices.append(data)
    return {"invoices": invoices}


@dashboard_bp.get("/recent-transactions")
@login_required
def recent_transactions():
    limit = int(request.args.get("limit", 5))
    txs = (
        Transaction.query.filter_by(user_id=g.current_user.id, status="confirmed")
        .order_by(Transaction.date.desc(), Transaction.created_at.desc())
        .limit(limit)
        .all()
    )
    return {"transactions": [t.to_dict() for t in txs]}
