"""Recorrentes: datas de ocorrencia, vencimento do periodo e a geracao dos
lancamentos das recorrentes automaticas.

sync_recurring(user_id) roda junto com as parcelas no login_required (no maximo
no primeiro acesso de cada usuario no dia, ver auth_decorator): assim o saldo e o dashboard
nunca dependem de alguem ter aberto a tela de Recorrentes.
"""

import datetime as dt

from sqlalchemy.orm import joinedload, selectinload

from app.core.extensions import db
from app.models import Account, RecurringTransaction, Transaction
from app.services.accounts.finance_service import (
    add_months,
    get_or_create_invoice,
    invoice_month_for_date,
    recalc_account_balance,
    recalc_credit_card_used_amount,
    recalc_invoice_total,
    safe_day,
)

_STEPS = {
    "monthly": lambda d: add_months(d, 1),
    "weekly": lambda d: d + dt.timedelta(days=7),
    "yearly": lambda d: add_months(d, 12),
}


def occurrences_between(first_date: dt.date, frequency: str, last_date, after: dt.date, until: dt.date):
    """Datas de um recorrente depois de `after` e ate `until` (inclusive): parte
    da data de inicio e anda de mes em mes, de semana em semana ou de ano em ano,
    sem passar de `last_date` (fim do recorrente, se houver)."""
    step = _STEPS.get(frequency)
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


def active_recurrings(user_id):
    """Recorrentes ativas do usuario, com conta (e cartao) e categoria ja carregadas:
    uma leitura so que as funcoes abaixo filtram em memoria."""
    return (
        RecurringTransaction.query.filter_by(user_id=user_id, active=True)
        .options(
            selectinload(RecurringTransaction.account).selectinload(Account.credit_card),
            selectinload(RecurringTransaction.category),
        )
        .all()
    )


def manual_due(recurrings, tx_type, start, end):
    """Recorrentes manuais (sem debito automatico) ainda nao pagas que vencem no periodo."""
    due = [
        r
        for r in recurrings
        if r.type == tx_type and not r.auto_debit and r.paid_at is None and start <= r.current_due_date <= end
    ]
    return sorted(due, key=lambda r: r.current_due_date)


def upcoming_on_credit(recurrings, start, end, today):
    """Despesas recorrentes no cartao que ainda vao acontecer (depois de hoje) e caem
    numa fatura que fecha no periodo. So' viram lancamento quando a data chega, entao
    ainda nao estao no total da fatura. Lista de (recorrente, data)."""
    result = []
    for r in recurrings:
        card = r.account.credit_card
        if r.type != "expense" or r.payment_method != "credit" or card is None:
            continue
        for date in occurrences_between(r.start_date, r.frequency, r.end_date, today, end):
            if start <= invoice_month_for_date(card, date) <= end:
                result.append((r, date))
    return sorted(result, key=lambda item: item[1])


def upcoming_auto(recurrings, tx_type, start, end, today):
    """Recorrentes automaticas fora do cartao que ainda vao acontecer no periodo. Elas
    so' viram lancamento quando a data chega, entao ainda nao estao em nenhum total.
    Lista de (recorrente, data)."""
    after = max(today, start - dt.timedelta(days=1))
    return [
        (r, date)
        for r in recurrings
        if r.type == tx_type and r.auto_debit and r.payment_method != "credit"
        for date in occurrences_between(r.start_date, r.frequency, r.end_date, after, end)
    ]


def due_date_for(day_of_month, reference=None):
    reference = reference or dt.date.today()
    return dt.date(reference.year, reference.month, safe_day(reference.year, reference.month, day_of_month))


def advance_if_needed(recurring):
    """Se o periodo atual ja foi pago e a data de vencimento ja passou, abre o proximo periodo."""
    today = dt.date.today()
    if recurring.paid_at is not None and recurring.current_due_date < today:
        next_due = add_months(recurring.current_due_date, 1)
        recurring.current_due_date = due_date_for(recurring.day_of_month, next_due)
        recurring.paid_at = None


def generate_occurrences(recurring: RecurringTransaction) -> list[dt.date]:
    """Ocorrencias entre start_date e o menor entre end_date e hoje. Nunca gera
    ocorrencia no futuro: cada mes so' passa a existir quando chega."""
    start = recurring.start_date
    return occurrences_between(start, recurring.frequency, recurring.end_date, start - dt.timedelta(days=1), dt.date.today())


def materialize_transactions(recurring: RecurringTransaction, existing_dates=None):
    """Cria as transacoes que ainda nao existem para as ocorrencias ate hoje do recorrente.
    Idempotente: pode ser chamada de novo sem duplicar o que ja foi gerado.
    Se for cobranca no cartao, resolve/cria a fatura de cada ocorrencia e recalcula os totais.

    existing_dates: quando informado (ver sync_recurring), evita uma query
    por recorrente - o caller ja buscou as datas existentes de TODOS os
    recorrentes ativos de uma vez so'."""
    occurrences = generate_occurrences(recurring)

    if existing_dates is None:
        existing_dates = {
            row[0]
            for row in db.session.query(Transaction.date)
            .filter(Transaction.recurring_transaction_id == recurring.id)
            .all()
        }

    is_credit = recurring.payment_method == "credit"
    credit_card = recurring.account.credit_card if is_credit else None
    touched_invoices = {}

    created_any = False
    for occurrence_date in occurrences:
        if occurrence_date in existing_dates:
            continue

        tx_kwargs = dict(
            user_id=recurring.user_id,
            account_id=recurring.account_id,
            category_id=recurring.category_id,
            description=recurring.description,
            amount=recurring.amount,
            type=recurring.type,
            date=occurrence_date,
            payment_method=recurring.payment_method,
            recurring_transaction_id=recurring.id,
        )

        if is_credit and credit_card:
            ref_month = invoice_month_for_date(credit_card, occurrence_date)
            invoice = get_or_create_invoice(credit_card, ref_month)
            touched_invoices[invoice.id] = invoice
            tx_kwargs["status"] = "confirmed"
            tx_kwargs["credit_card_invoice_id"] = invoice.id
        else:
            tx_kwargs["status"] = "confirmed" if recurring.auto_confirm else "scheduled"

        tx = Transaction(**tx_kwargs)
        db.session.add(tx)
        created_any = True

    if occurrences and created_any:
        recurring.next_run_date = occurrences[-1]

    if touched_invoices:
        db.session.flush()
        for invoice in touched_invoices.values():
            recalc_invoice_total(invoice)
        recalc_credit_card_used_amount(credit_card)
    elif created_any:
        # Fora do cartao o lancamento mexe no saldo da conta.
        db.session.flush()
        recalc_account_balance(recurring.account)


def sync_recurring(user_id):
    """Gera os lancamentos que ja chegaram das recorrentes automaticas e abre o
    proximo periodo das manuais ja pagas."""
    # UMA UNICA query com eager load de account/credit_card (usados dentro
    # de materialize_transactions), em vez de deixar recurring.account.credit_card
    # disparar 1 query por recorrente ativo dentro do loop abaixo.
    active = (
        RecurringTransaction.query.filter_by(user_id=user_id, active=True)
        .options(joinedload(RecurringTransaction.account).joinedload(Account.credit_card))
        .all()
    )

    auto_debit_ids = [r.id for r in active if r.auto_debit]
    # UMA UNICA query com recurring_transaction_id IN (...) para as datas ja
    # materializadas de TODOS os recorrentes ativos, em vez de uma query por
    # recorrente dentro de _materialize_transactions (era o maior N+1 desta
    # rota - roda em toda requisicao GET, sem cache/paginacao).
    existing_dates_by_recurring_id = {}
    if auto_debit_ids:
        for recurring_id, date in db.session.query(
            Transaction.recurring_transaction_id, Transaction.date
        ).filter(Transaction.recurring_transaction_id.in_(auto_debit_ids)):
            existing_dates_by_recurring_id.setdefault(recurring_id, set()).add(date)

    for recurring in active:
        if recurring.auto_debit:
            materialize_transactions(recurring, existing_dates_by_recurring_id.get(recurring.id, set()))
        else:
            advance_if_needed(recurring)
