import datetime as dt
from calendar import monthrange
from decimal import Decimal

from flask import Blueprint, g, request

from app.auth_decorator import login_required
from app.errors import ApiError
from app.extensions import commit_if_dirty, db
from app.models import Account, Bank, Category, CreditCard, CreditCardInvoice, Transaction
from app.routes import investments as inv
from app.services.finance_service import add_months
from app.services.tax_report_service import build_tax_report

reports_bp = Blueprint("reports", __name__)


@reports_bp.get("/monthly-comparison")
@login_required
def monthly_comparison():
    months = int(request.args.get("months", 6))
    today = dt.date.today()
    cursor = dt.date(today.year, today.month, 1)
    periods = [add_months(cursor, -i) for i in range(months - 1, -1, -1)]

    result = []
    for period in periods:
        start = period
        end = dt.date(period.year, period.month, monthrange(period.year, period.month)[1])
        rows = (
            db.session.query(Transaction.type, db.func.coalesce(db.func.sum(Transaction.amount), 0))
            .filter(
                Transaction.user_id == g.current_user.id,
                Transaction.date >= start,
                Transaction.date <= end,
                Transaction.status == "confirmed",
                Transaction.is_invoice_payment.is_(False),
                Transaction.is_transfer.is_(False),
            )
            .group_by(Transaction.type)
            .all()
        )
        totals = {"income": Decimal("0"), "expense": Decimal("0")}
        for t, v in rows:
            totals[t] = v
        result.append(
            {
                "year": period.year,
                "month": period.month,
                "income": float(totals["income"]),
                "expense": float(totals["expense"]),
                "balance": float(totals["income"] - totals["expense"]),
            }
        )
    return {"months": result}


def _parse_range():
    """Periodo do relatorio (start/end em ISO); padrao: mes atual."""
    today = dt.date.today()
    try:
        start = dt.date.fromisoformat(request.args["start"]) if request.args.get("start") else dt.date(today.year, today.month, 1)
        end = (
            dt.date.fromisoformat(request.args["end"])
            if request.args.get("end")
            else dt.date(today.year, today.month, monthrange(today.year, today.month)[1])
        )
    except ValueError:
        raise ApiError("Período inválido", 400)
    if end < start:
        raise ApiError("O fim do período não pode ser antes do início", 400)
    if (end - start).days > 366 * 5:
        raise ApiError("Período grande demais", 400)
    return start, end


def _period_filters(start, end):
    return [
        Transaction.user_id == g.current_user.id,
        Transaction.date >= start,
        Transaction.date <= end,
        Transaction.status == "confirmed",
        Transaction.is_invoice_payment.is_(False),
        Transaction.is_transfer.is_(False),
    ]


def _totals(start, end):
    rows = (
        db.session.query(Transaction.type, db.func.coalesce(db.func.sum(Transaction.amount), 0))
        .filter(*_period_filters(start, end))
        .group_by(Transaction.type)
        .all()
    )
    totals = {"income": Decimal("0"), "expense": Decimal("0")}
    for t, v in rows:
        totals[t] = v
    return totals


@reports_bp.get("/overview")
@login_required
def overview():
    """Visao geral: totais, categorias, evolucao mensal e maiores gastos do periodo."""
    start, end = _parse_range()
    totals = _totals(start, end)
    span = (end - start).days + 1
    prev_end = start - dt.timedelta(days=1)
    prev_start = prev_end - dt.timedelta(days=span - 1)
    prev = _totals(prev_start, prev_end)

    def by_category(kind):
        rows = (
            db.session.query(Category.name, Category.icon, Category.color_hex, db.func.sum(Transaction.amount), db.func.count())
            .join(Category, Category.id == Transaction.category_id)
            .filter(*_period_filters(start, end), Transaction.type == kind)
            .group_by(Category.id, Category.name, Category.icon, Category.color_hex)
            .order_by(db.func.sum(Transaction.amount).desc())
            .all()
        )
        return [
            {"name": n, "icon": i, "color": c, "total": float(v), "count": cnt} for n, i, c, v, cnt in rows
        ]

    series = []
    cursor = dt.date(start.year, start.month, 1)
    while cursor <= end:
        m_start = max(cursor, start)
        m_end = min(dt.date(cursor.year, cursor.month, monthrange(cursor.year, cursor.month)[1]), end)
        t = _totals(m_start, m_end)
        series.append(
            {
                "year": cursor.year,
                "month": cursor.month,
                "income": float(t["income"]),
                "expense": float(t["expense"]),
                "balance": float(t["income"] - t["expense"]),
            }
        )
        cursor = add_months(cursor, 1)

    top = (
        Transaction.query.filter(*_period_filters(start, end), Transaction.type == "expense")
        .order_by(Transaction.amount.desc())
        .limit(10)
        .all()
    )
    accounts = (
        Account.query.filter(Account.user_id == g.current_user.id, Account.archived.is_(False), Account.type != "credit_card")
        .order_by(Account.name)
        .all()
    )
    banks = {b.id: b for b in Bank.query.filter(Bank.user_id == g.current_user.id).all()}
    return {
        "start": start.isoformat(),
        "end": end.isoformat(),
        "income": float(totals["income"]),
        "expense": float(totals["expense"]),
        "balance": float(totals["income"] - totals["expense"]),
        "previous": {
            "start": prev_start.isoformat(),
            "end": prev_end.isoformat(),
            "income": float(prev["income"]),
            "expense": float(prev["expense"]),
        },
        "expense_by_category": by_category("expense"),
        "income_by_category": by_category("income"),
        "months": series,
        "top_expenses": [
            {
                "date": t.date.isoformat(),
                "description": t.description,
                "amount": float(t.amount),
                "category": t.category.name if t.category else None,
                "account": t.account.name if t.account else None,
            }
            for t in top
        ],
        "accounts": [
            {
                "name": a.name,
                "bank": banks[a.bank_id].name if a.bank_id in banks else None,
                "type": a.type,
                "currency": a.currency,
                "balance": float(a.balance),
            }
            for a in accounts
        ],
    }


@reports_bp.get("/statement")
@login_required
def statement():
    """Extrato do periodo: lancamentos, movimento por conta e faturas de cartao."""
    start, end = _parse_range()
    account_id = request.args.get("account_id")
    query = Transaction.query.filter(
        Transaction.user_id == g.current_user.id,
        Transaction.date >= start,
        Transaction.date <= end,
        Transaction.status == "confirmed",
    )
    if account_id:
        query = query.filter(Transaction.account_id == account_id)
    txs = query.order_by(Transaction.date, Transaction.created_at).limit(5000).all()

    per_account = {}
    for t in txs:
        if t.is_transfer or t.is_invoice_payment:
            continue
        row = per_account.setdefault(
            str(t.account_id), {"name": t.account.name if t.account else "", "income": Decimal("0"), "expense": Decimal("0")}
        )
        row[t.type] += t.amount

    invoices = (
        CreditCardInvoice.query.join(CreditCard, CreditCard.id == CreditCardInvoice.credit_card_id)
        .join(Account, Account.id == CreditCard.account_id)
        .filter(
            Account.user_id == g.current_user.id,
            CreditCardInvoice.reference_month >= dt.date(start.year, start.month, 1),
            CreditCardInvoice.reference_month <= end,
        )
        .order_by(CreditCardInvoice.reference_month, Account.name)
        .all()
    )
    card_names = {
        c.id: c.account.name for c in CreditCard.query.join(Account).filter(Account.user_id == g.current_user.id).all()
    }
    return {
        "start": start.isoformat(),
        "end": end.isoformat(),
        "transactions": [
            {
                "date": t.date.isoformat(),
                "description": t.description,
                "amount": float(t.amount),
                "type": t.type,
                "category": t.category.name if t.category else None,
                "account": t.account.name if t.account else None,
                "payment_method": t.payment_method,
                "is_transfer": t.is_transfer,
                "is_invoice_payment": t.is_invoice_payment,
                "installment_number": t.installment_number,
            }
            for t in txs
        ],
        "per_account": [
            {"name": v["name"], "income": float(v["income"]), "expense": float(v["expense"])} for v in per_account.values()
        ],
        "invoices": [
            {
                **i.to_dict(),
                "card": card_names.get(i.credit_card_id, ""),
            }
            for i in invoices
        ],
        "truncated": len(txs) >= 5000,
    }


@reports_bp.get("/tax")
@login_required
def tax():
    """Apoio ao Imposto de Renda do ano-base (?year=)."""
    today = dt.date.today()
    try:
        year = int(request.args.get("year", today.year - 1))
    except ValueError:
        raise ApiError("Ano inválido", 400)
    if year < 2000 or year > today.year:
        raise ApiError("Ano inválido", 400)

    def projected(kind, asset, end):
        fn = inv._pre_fixado_projected_value if kind == "pre" else inv._pos_fixado_projected_value
        try:
            return fn(asset, end)
        except Exception:  # noqa: BLE001 - projecao e' so' referencia; nao derruba o relatorio
            return None

    result = build_tax_report(
        g.current_user, year, inv._resolve_market_events_for_assets, inv._effective_transactions, projected
    )
    commit_if_dirty()
    return result


@reports_bp.get("/portfolio")
@login_required
def portfolio():
    """Carteira de investimentos: posicao atual, alocacao, operacoes e proventos do periodo."""
    from sqlalchemy.orm import selectinload

    from app.models import Asset, AssetTransaction, Dividend, InvestmentAccount
    from app.services.quotes_service import convert_to_brl, get_brl_rates

    start, end = _parse_range()
    inv._settle_all_matured_fixed_income(g.current_user.id)
    inv_accounts = inv._owned_investment_accounts()
    accounts = {a.id: a for a in Account.query.filter(Account.id.in_([ia.account_id for ia in inv_accounts])).all()}
    ia_by_id = {ia.id: ia for ia in inv_accounts}
    assets = (
        Asset.query.filter(Asset.investment_account_id.in_(list(ia_by_id)))
        .options(selectinload(Asset.asset_transactions), selectinload(Asset.dividends))
        .all()
        if ia_by_id
        else []
    )
    currency_by_ia = {ia.id: accounts[ia.account_id].currency for ia in inv_accounts}
    inv._apply_cached_crypto_prices(assets, currency_by_ia)
    inv._apply_cached_stock_prices(assets, currency_by_ia)
    splits, merges, cutoffs = inv._resolve_market_events_for_assets(assets)
    rates, _ = get_brl_rates()

    def brl(value, currency):
        return float(convert_to_brl(Decimal(str(value)), currency, rates)) if value is not None else None

    positions, allocation = [], {}
    trades, dividends_list, div_by_asset, div_by_month = [], [], {}, {}
    for asset in assets:
        ia = ia_by_id[asset.investment_account_id]
        currency = currency_by_ia[ia.id]
        pos = inv._asset_position(asset, splits, merges, cutoffs)
        if pos["quantity"] > 0:
            value = pos["current_amount"] if pos["current_amount"] is not None else pos["invested_amount"]
            positions.append(
                {
                    "name": asset.name,
                    "code": asset.code,
                    "type": asset.type,
                    "broker": ia.broker_name,
                    "currency": currency,
                    "quantity": pos["quantity"],
                    "avg_unit_price": pos["avg_unit_price"],
                    "invested": pos["invested_amount"],
                    "current": pos["current_amount"],
                    "dividends_total": pos["dividends_total"],
                    "return_pct": pos["total_return_pct"],
                    "value_brl": brl(value, currency),
                    "invested_brl": brl(pos["invested_amount"], currency),
                }
            )
            allocation[asset.type] = allocation.get(asset.type, 0) + brl(value, currency)
        for tx in asset.asset_transactions:
            if start <= tx.date <= end:
                trades.append(
                    {
                        "date": tx.date.isoformat(),
                        "type": tx.type,
                        "name": asset.name,
                        "code": asset.code,
                        "quantity": float(tx.quantity),
                        "unit_price": float(tx.unit_price),
                        "total": float(tx.total_amount),
                        "fee": float(tx.fee_amount),
                        "currency": currency,
                    }
                )
        for d in asset.dividends:
            if start <= d.date <= end:
                amount_brl = brl(d.amount, currency)
                dividends_list.append(
                    {
                        "date": d.date.isoformat(),
                        "name": asset.name,
                        "code": asset.code,
                        "kind": d.kind,
                        "amount": float(d.amount),
                        "amount_brl": amount_brl,
                        "currency": currency,
                    }
                )
                label = asset.code or asset.name
                div_by_asset[label] = div_by_asset.get(label, 0) + amount_brl
                key = d.date.strftime("%Y-%m")
                div_by_month[key] = div_by_month.get(key, 0) + amount_brl
    commit_if_dirty()

    value_total = sum(p["value_brl"] or 0 for p in positions)
    invested_total = sum(p["invested_brl"] or 0 for p in positions)
    positions.sort(key=lambda p: -(p["value_brl"] or 0))
    trades.sort(key=lambda t: t["date"])
    dividends_list.sort(key=lambda d: d["date"])
    return {
        "start": start.isoformat(),
        "end": end.isoformat(),
        "value_total": value_total,
        "invested_total": invested_total,
        "result_total": value_total - invested_total,
        "dividends_total": sum(div_by_month.values()),
        "positions": positions,
        "allocation": [{"type": k, "value": v} for k, v in sorted(allocation.items(), key=lambda kv: -kv[1])],
        "trades": trades,
        "dividends": dividends_list,
        "dividends_by_asset": [{"name": k, "total": v} for k, v in sorted(div_by_asset.items(), key=lambda kv: -kv[1])],
        "dividends_by_month": [{"month": k, "total": v} for k, v in sorted(div_by_month.items())],
    }
