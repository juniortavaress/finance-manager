"""Conta corrente mes a mes num ano: entrou, saiu, investiu e o saldo no fim de cada mes."""

import datetime as dt
from decimal import Decimal

from sqlalchemy.orm import aliased

from app.core.extensions import db
from app.models import Account, Bank, Transaction
from app.services.market.quotes_service import convert_to_brl, get_brl_rates

ZERO = Decimal("0")
KINDS = ("income", "expense", "invested", "transfers")


def _flow_kind(is_transfer, tx_type, pair_type):
    if not is_transfer:
        return tx_type
    return "invested" if pair_type == "investment" else "transfers"


def checking_year(user_id, year, bank_id=None):
    """Meses do ano (ate o atual) das contas correntes. Com `bank_id`, na moeda do
    banco; sem ele, todos os bancos somados em reais. "Saiu" inclui o pagamento
    de fatura, como no extrato: aqui conta o que saiu da conta."""
    query = Account.query.join(Bank, Bank.id == Account.bank_id).filter(
        Account.user_id == user_id,
        Account.type == "checking",
        Account.archived.is_(False),
        Bank.archived.is_(False),
    )
    if bank_id:
        query = query.filter(Account.bank_id == bank_id)
    accounts = query.all()
    currencies = {a.id: a.currency for a in accounts}
    single = len(set(currencies.values())) == 1 and bool(bank_id)
    currency = accounts[0].currency if single else "BRL"
    fx_rates = None if single else get_brl_rates()[0]

    def convert(value, account_id):
        return value if single else convert_to_brl(value, currencies[account_id], fx_rates)

    # O saldo de cada mes sai do atual, desfazendo o que veio depois dele.
    balance = sum((convert(a.balance, a.id) for a in accounts), ZERO)
    pair = aliased(Transaction)
    pair_account = aliased(Account)
    month_of = db.func.date_trunc("month", Transaction.date)
    rows = (
        db.session.query(
            Transaction.account_id,
            month_of,
            Transaction.is_transfer,
            Transaction.type,
            pair_account.type,
            db.func.sum(Transaction.amount),
        )
        .outerjoin(pair, pair.id == Transaction.transfer_pair_id)
        .outerjoin(pair_account, pair_account.id == pair.account_id)
        .filter(
            Transaction.account_id.in_(list(currencies)),
            Transaction.status == "confirmed",
            Transaction.payment_method != "credit",
            Transaction.date >= dt.date(year, 1, 1),
        )
        .group_by(Transaction.account_id, month_of, Transaction.is_transfer, Transaction.type, pair_account.type)
        .all()
    )

    today = dt.date.today()
    months = {m: dict.fromkeys(KINDS, ZERO) for m in range(1, 13) if dt.date(year, m, 1) <= today}
    for account_id, month_start, is_transfer, tx_type, pair_type, total in rows:
        amount = convert(total, account_id)
        signed = amount if tx_type == "income" else -amount
        if month_start.year > year or month_start.month not in months:
            balance -= signed
            continue
        kind = _flow_kind(is_transfer, tx_type, pair_type)
        # Investido e' o aporte liquido: resgate entra como negativo.
        months[month_start.month][kind] += {"invested": -signed, "transfers": signed}.get(kind, amount)

    result = []
    for month in sorted(months, reverse=True):
        flows = months[month]
        net = flows["income"] - flows["expense"] - flows["invested"] + flows["transfers"]
        result.append(
            {
                "month": month,
                **{kind: round(float(value), 2) for kind, value in flows.items()},
                "net": round(float(net), 2),
                "balance": round(float(balance), 2),
            }
        )
        balance -= net
    return {
        "year": year,
        "currency": currency,
        "opening": round(float(balance), 2),
        "months": result[::-1],
    }
