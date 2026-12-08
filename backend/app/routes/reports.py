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
from app.services.tax_report_service import _balance_as_of, build_tax_report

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


DIVIDEND_LABEL = "Proventos de investimentos"


def _dividend_category_ids():
    """Categoria interna dos proventos (nome "Investimentos"): no relatorio aparece como proventos."""
    from app.routes.dividends import DIVIDEND_CATEGORY_NAME

    return {
        c.id
        for c in Category.query.filter_by(user_id=g.current_user.id, name=DIVIDEND_CATEGORY_NAME, archived=True).all()
    }


def _investment_flow(start, end):
    """Aportes (conta -> investimento) e resgates (investimento -> conta) no periodo, pelo lado da conta comum."""
    from sqlalchemy.orm import aliased

    pair = aliased(Transaction)
    pair_account = aliased(Account)
    rows = (
        db.session.query(Transaction.type, db.func.coalesce(db.func.sum(Transaction.amount), 0))
        .join(Account, Account.id == Transaction.account_id)
        .join(pair, pair.id == Transaction.transfer_pair_id)
        .join(pair_account, pair_account.id == pair.account_id)
        .filter(
            Transaction.user_id == g.current_user.id,
            Transaction.date >= start,
            Transaction.date <= end,
            Transaction.status == "confirmed",
            Transaction.is_transfer.is_(True),
            Account.type != "investment",
            pair_account.type == "investment",
        )
        .group_by(Transaction.type)
        .all()
    )
    flow = {"income": Decimal("0"), "expense": Decimal("0")}
    for t, v in rows:
        flow[t] = v
    return {"invested": flow["expense"], "redeemed": flow["income"]}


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
    flow = _investment_flow(start, end)
    dividend_cats = _dividend_category_ids()

    def by_category(kind):
        rows = (
            db.session.query(
                Category.id, Category.name, Category.icon, Category.color_hex, db.func.sum(Transaction.amount), db.func.count()
            )
            .join(Category, Category.id == Transaction.category_id)
            .filter(*_period_filters(start, end), Transaction.type == kind)
            .group_by(Category.id, Category.name, Category.icon, Category.color_hex)
            .order_by(db.func.sum(Transaction.amount).desc())
            .all()
        )
        return [
            {
                "name": DIVIDEND_LABEL if cid in dividend_cats else n,
                "icon": i,
                "color": c,
                "total": float(v),
                "count": cnt,
                "dividends": cid in dividend_cats,
            }
            for cid, n, i, c, v, cnt in rows
        ]

    series = []
    cursor = dt.date(start.year, start.month, 1)
    while cursor <= end:
        m_start = max(cursor, start)
        m_end = min(dt.date(cursor.year, cursor.month, monthrange(cursor.year, cursor.month)[1]), end)
        t = _totals(m_start, m_end)
        f = _investment_flow(m_start, m_end)
        series.append(
            {
                "year": cursor.year,
                "month": cursor.month,
                "income": float(t["income"]),
                "expense": float(t["expense"]),
                "balance": float(t["income"] - t["expense"]),
                "invested": float(f["invested"]),
                "redeemed": float(f["redeemed"]),
                "net_invested": float(f["invested"] - f["redeemed"]),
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
        "invested": float(flow["invested"]),
        "redeemed": float(flow["redeemed"]),
        "net_invested": float(flow["invested"] - flow["redeemed"]),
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
                "balance": float(a.balance if end >= dt.date.today() else _balance_as_of(a, end)),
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
    # Contas de investimento ficam de fora: o extrato e' do dia a dia (contas e cartoes).
    query = Transaction.query.join(Account, Account.id == Transaction.account_id).filter(
        Transaction.user_id == g.current_user.id,
        Transaction.date >= start,
        Transaction.date <= end,
        Transaction.status == "confirmed",
        Account.type != "investment",
    )
    if account_id:
        query = query.filter(Transaction.account_id == account_id)
    txs = query.order_by(Transaction.date, Transaction.created_at).limit(5000).all()
    banks = {b.id: b for b in Bank.query.filter(Bank.user_id == g.current_user.id).all()}
    dividend_cats = _dividend_category_ids()

    def bank_of(account):
        bank = banks.get(account.bank_id) if account else None
        return (bank.name if bank else "Sem banco"), (bank.color_hex if bank else "#5C6D6A")

    per_account = {}
    for t in txs:
        bank_name, bank_color = bank_of(t.account)
        row = per_account.setdefault(
            str(t.account_id),
            {
                "name": t.account.name if t.account else "",
                "type": t.account.type if t.account else None,
                "bank": bank_name,
                "bank_color": bank_color,
                "income": Decimal("0"),
                "expense": Decimal("0"),
                "dividends": Decimal("0"),
            },
        )
        if t.is_transfer or t.is_invoice_payment:
            continue
        row[t.type] += t.amount
        if t.type == "income" and t.category_id in dividend_cats:
            row["dividends"] += t.amount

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
                "category": DIVIDEND_LABEL if t.category_id in dividend_cats else (t.category.name if t.category else None),
                "account": t.account.name if t.account else None,
                "account_id": str(t.account_id),
                "account_type": t.account.type if t.account else None,
                "bank": bank_of(t.account)[0],
                "bank_color": bank_of(t.account)[1],
                "payment_method": t.payment_method,
                "is_transfer": t.is_transfer,
                "is_invoice_payment": t.is_invoice_payment,
                "installment_number": t.installment_number,
            }
            for t in txs
        ],
        "per_account": sorted(
            (
                {
                    "id": k,
                    "name": v["name"],
                    "type": v["type"],
                    "bank": v["bank"],
                    "bank_color": v["bank_color"],
                    "income": float(v["income"]),
                    "expense": float(v["expense"]),
                    "dividends": float(v["dividends"]),
                }
                for k, v in per_account.items()
            ),
            key=lambda r: (r["bank"].lower(), r["name"].lower()),
        ),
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
    today = dt.date.today()
    as_of = min(end, today)
    historical = as_of < today
    inv._settle_all_matured_fixed_income(g.current_user.id)
    inv_accounts = inv._owned_investment_accounts()
    accounts = {a.id: a for a in Account.query.filter(Account.id.in_([ia.account_id for ia in inv_accounts])).all()}
    banks = {b.id: b for b in Bank.query.filter(Bank.user_id == g.current_user.id).all()}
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

    def broker_of(ia):
        acc = accounts.get(ia.account_id)
        bank = banks.get(acc.bank_id) if acc else None
        name = ia.broker_name or (bank.name if bank else None) or (acc.name if acc else "Corretora")
        return name, (bank.color_hex if bank else "#0F5C5C")

    def position_as_of(asset, currency):
        """Posicao no fim do periodo: quantidade e custo ate a data e o valor pela cotacao daquele dia."""
        if not historical:
            pos = inv._asset_position(asset, splits, merges, cutoffs)
            return pos, False
        quantity = cost = avg = Decimal("0")
        txs = inv._effective_transactions(asset, splits, merges, cutoffs)
        for tx in txs:
            if tx.date > as_of:
                break
            if tx.type == "buy":
                cost += tx.quantity * tx.unit_price + tx.fee_amount
                quantity += tx.quantity
                avg = (cost / quantity) if quantity > 0 else Decimal("0")
            else:
                cost -= tx.quantity * avg
                quantity -= tx.quantity
        value, estimated = None, False
        if quantity > 0:
            if asset.type == "renda_fixa" and asset.fixed_income_type in ("pre_fixado", "pos_fixado"):
                fn = inv._pre_fixado_projected_value if asset.fixed_income_type == "pre_fixado" else inv._pos_fixado_projected_value
                try:
                    value = fn(asset, as_of)
                except Exception:  # noqa: BLE001 - sem projecao, fica o custo
                    value = None
            else:
                price = inv._price_on_or_before(asset, currency, as_of)
                if price is not None:
                    value = quantity * Decimal(str(price))
            if value is None:
                value, estimated = cost, True
        divs = sum(
            (amt for d, amt in inv._effective_dividends(asset, merges, cutoffs) if d <= as_of), Decimal("0")
        )
        ret = float(((Decimal(str(value)) + divs) / cost - 1) * 100) if quantity > 0 and cost > 0 else None
        return (
            {
                "quantity": float(quantity),
                "avg_unit_price": float(avg),
                "invested_amount": float(cost.quantize(Decimal("0.01"))),
                "current_amount": float(value) if value is not None else None,
                "dividends_total": float(divs),
                "total_return_pct": ret,
            },
            estimated,
        )

    positions, allocation = [], {}
    trades, dividends_list, div_by_asset, div_by_month = [], [], {}, {}
    for asset in assets:
        ia = ia_by_id[asset.investment_account_id]
        currency = currency_by_ia[ia.id]
        broker, broker_color = broker_of(ia)
        pos, estimated = position_as_of(asset, currency)
        if pos["quantity"] > 0:
            value = pos["current_amount"] if pos["current_amount"] is not None else pos["invested_amount"]
            positions.append(
                {
                    "name": asset.name,
                    "code": asset.code,
                    "type": asset.type,
                    "broker": broker,
                    "broker_color": broker_color,
                    "currency": currency,
                    "quantity": pos["quantity"],
                    "avg_unit_price": pos["avg_unit_price"],
                    "invested": pos["invested_amount"],
                    "current": pos["current_amount"],
                    "dividends_total": pos["dividends_total"],
                    "return_pct": pos["total_return_pct"],
                    "value_brl": brl(value, currency),
                    "invested_brl": brl(pos["invested_amount"], currency),
                    "estimated": estimated,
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
                        "asset_type": asset.type,
                        "broker": broker,
                        "broker_color": broker_color,
                        "quantity": float(tx.quantity),
                        "unit_price": float(tx.unit_price),
                        "total": float(tx.total_amount),
                        "fee": float(tx.fee_amount),
                        "currency": currency,
                        "total_brl": brl(tx.total_amount, currency),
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
                        "asset_type": asset.type,
                        "broker": broker,
                        "broker_color": broker_color,
                        "kind": d.kind,
                        "amount": float(d.amount),
                        "amount_brl": amount_brl,
                        "currency": currency,
                    }
                )
                label = asset.code or asset.name
                entry = div_by_asset.setdefault(
                    (broker, label), {"name": label, "broker": broker, "color": broker_color, "total": 0}
                )
                entry["total"] += amount_brl
                key = d.date.strftime("%Y-%m")
                div_by_month[key] = div_by_month.get(key, 0) + amount_brl
    commit_if_dirty()

    value_total = sum(p["value_brl"] or 0 for p in positions)
    invested_total = sum(p["invested_brl"] or 0 for p in positions)
    type_order = {t: i for i, t in enumerate(("renda_fixa", "acoes", "fii", "etf", "fundos", "cripto", "outro"))}

    def by_broker_type_name(item, type_key):
        return (item["broker"].lower(), type_order.get(item[type_key], 99), (item["code"] or item["name"]).lower())

    positions.sort(key=lambda p: by_broker_type_name(p, "type"))
    trades.sort(key=lambda t: (t["broker"].lower(), t["date"], type_order.get(t["asset_type"], 99), (t["code"] or t["name"]).lower()))
    dividends_list.sort(
        key=lambda d: (d["broker"].lower(), d["date"], type_order.get(d["asset_type"], 99), (d["code"] or d["name"]).lower())
    )
    by_broker = {}
    for p in positions:
        b = by_broker.setdefault(p["broker"], {"broker": p["broker"], "color": p["broker_color"], "value": 0, "invested": 0, "dividends": 0})
        b["value"] += p["value_brl"] or 0
        b["invested"] += p["invested_brl"] or 0
    for d in dividends_list:
        b = by_broker.setdefault(d["broker"], {"broker": d["broker"], "color": d["broker_color"], "value": 0, "invested": 0, "dividends": 0})
        b["dividends"] += d["amount_brl"] or 0
    return {
        "start": start.isoformat(),
        "end": end.isoformat(),
        "as_of": as_of.isoformat(),
        "historical": historical,
        "value_total": value_total,
        "invested_total": invested_total,
        "result_total": value_total - invested_total,
        "dividends_total": sum(div_by_month.values()),
        "positions": positions,
        "allocation": [{"type": k, "value": v} for k, v in sorted(allocation.items(), key=lambda kv: -kv[1])],
        "brokers": sorted(by_broker.values(), key=lambda b: b["broker"].lower()),
        "trades": trades,
        "dividends": dividends_list,
        "dividends_by_asset": sorted(div_by_asset.values(), key=lambda a: -a["total"]),
        "dividends_by_month": [{"month": k, "total": v} for k, v in sorted(div_by_month.items())],
    }
