import datetime as dt
from calendar import monthrange
from decimal import Decimal

from app.core.extensions import db
from app.models import (
    Account,
    Asset,
    AssetTransaction,
    CreditCardInvoice,
    Dividend,
    DividendSchedule,
    InstallmentPlan,
    RecurringTransaction,
    Settlement,
    SharedExpense,
    Transaction,
)


def safe_day(year: int, month: int, day: int) -> int:
    last_day = monthrange(year, month)[1]
    return min(day, last_day)


def month_bounds(year: int, month: int):
    """Primeiro e ultimo dia do mes."""
    return dt.date(year, month, 1), dt.date(year, month, monthrange(year, month)[1])


def add_months(base: dt.date, months: int) -> dt.date:
    total = base.month - 1 + months
    year = base.year + total // 12
    month = total % 12 + 1
    day = safe_day(year, month, base.day)
    return dt.date(year, month, day)


def day_after_closing(credit_card, reference_month: dt.date) -> dt.date:
    """Primeiro dia apos o fechamento da fatura do mes de referencia."""
    ref = reference_month.replace(day=1)
    closing_date = dt.date(ref.year, ref.month, safe_day(ref.year, ref.month, credit_card.closing_day))
    return closing_date + dt.timedelta(days=1)


def invoice_cycle_start(credit_card, reference_month: dt.date) -> dt.date:
    """Primeiro dia do ciclo da fatura de referencia (dia apos o fechamento do mes anterior).

    E a data das parcelas 2..N: cai dentro da propria fatura, entao data e fatura sempre concordam.
    """
    return day_after_closing(credit_card, add_months(reference_month.replace(day=1), -1))


def mark_installment_plan_completed_if_done(plan: InstallmentPlan):
    remaining = Transaction.query.filter_by(installment_plan_id=plan.id, status="scheduled").count()
    if remaining == 0:
        plan.status = "completed"


def recalc_installment_plan_total(plan: InstallmentPlan):
    total = (
        db.session.query(db.func.coalesce(db.func.sum(Transaction.amount), 0))
        .filter(Transaction.installment_plan_id == plan.id)
        .scalar()
    ) or Decimal("0")
    plan.total_amount = total


def recalc_account_balance(account: Account):
    total = (
        db.session.query(db.func.coalesce(db.func.sum(Transaction.amount), 0))
        .filter(
            Transaction.account_id == account.id,
            Transaction.payment_method != "credit",
            Transaction.status == "confirmed",
            Transaction.type == "income",
        )
        .scalar()
    ) or Decimal("0")

    total_out = (
        db.session.query(db.func.coalesce(db.func.sum(Transaction.amount), 0))
        .filter(
            Transaction.account_id == account.id,
            Transaction.payment_method != "credit",
            Transaction.status == "confirmed",
            Transaction.type == "expense",
        )
        .scalar()
    ) or Decimal("0")

    account.balance = account.opening_balance + total - total_out


def get_or_create_invoice(credit_card, reference_month: dt.date) -> CreditCardInvoice:
    ref = reference_month.replace(day=1)
    invoice = CreditCardInvoice.query.filter_by(credit_card_id=credit_card.id, reference_month=ref).first()
    if invoice:
        return invoice

    closing_date = dt.date(ref.year, ref.month, safe_day(ref.year, ref.month, credit_card.closing_day))
    due_month = ref if credit_card.due_day > credit_card.closing_day else add_months(ref, 1)
    due_date = dt.date(due_month.year, due_month.month, safe_day(due_month.year, due_month.month, credit_card.due_day))

    invoice = CreditCardInvoice(
        credit_card_id=credit_card.id,
        reference_month=ref,
        closing_date=closing_date,
        due_date=due_date,
        total_amount=0,
        status="open",
    )
    db.session.add(invoice)
    db.session.flush()
    return invoice


def invoice_month_for_date(credit_card, purchase_date: dt.date) -> dt.date:
    """Fatura em que uma compra cai: se a data e apos o fechamento, vai pra fatura do mes seguinte."""
    if purchase_date.day > credit_card.closing_day:
        return add_months(purchase_date.replace(day=1), 1)
    return purchase_date.replace(day=1)


def refresh_invoice_status(invoice: CreditCardInvoice):
    """Status coerente com os valores: paga quando o pago cobre o total
    (nao fica "fechada" se o total voltou a bater com o pago depois de uma
    edicao/exclusao de compra), senao aberta ate o fechamento e fechada depois."""
    fully_paid = invoice.paid_amount >= invoice.total_amount and (
        invoice.total_amount > 0 or invoice.status == "paid"
    )
    if fully_paid:
        invoice.status = "paid"
        if invoice.paid_at is None:
            invoice.paid_at = dt.datetime.now(dt.timezone.utc)
    else:
        invoice.status = "closed" if dt.date.today() > invoice.closing_date else "open"
        invoice.paid_at = None


def recalc_invoice_total(invoice: CreditCardInvoice):
    total = (
        db.session.query(db.func.coalesce(db.func.sum(Transaction.amount), 0))
        .filter(Transaction.credit_card_invoice_id == invoice.id, Transaction.type == "expense")
        .scalar()
    ) or Decimal("0")
    invoice.total_amount = total
    refresh_invoice_status(invoice)


def recalc_invoice_paid_amount(invoice: CreditCardInvoice):
    paid = (
        db.session.query(db.func.coalesce(db.func.sum(Transaction.amount), 0))
        .filter(
            Transaction.invoice_payment_for_id == invoice.id,
            Transaction.is_invoice_payment.is_(True),
            Transaction.status == "confirmed",
        )
        .scalar()
    ) or Decimal("0")

    invoice.paid_amount = paid
    refresh_invoice_status(invoice)


def recalc_credit_card_used_amount(credit_card):
    open_invoices_total = (
        db.session.query(
            db.func.coalesce(db.func.sum(CreditCardInvoice.total_amount - CreditCardInvoice.paid_amount), 0)
        )
        .filter(
            CreditCardInvoice.credit_card_id == credit_card.id,
            CreditCardInvoice.status.in_(("open", "closed")),
            CreditCardInvoice.total_amount > CreditCardInvoice.paid_amount,
        )
        .scalar()
    ) or Decimal("0")

    future_installments_total = Decimal("0")
    plans = InstallmentPlan.query.filter_by(credit_card_id=credit_card.id, status="active").all()
    for plan in plans:
        last_invoiced = (
            db.session.query(db.func.max(Transaction.installment_number))
            .filter(Transaction.installment_plan_id == plan.id)
            .scalar()
        ) or 0
        remaining = max(plan.installments_count - last_invoiced, 0)
        future_installments_total += plan.installment_amount * remaining

    credit_card.used_amount = open_invoices_total + future_installments_total


def sync_due_installments(user_id):
    """Confirma parcelas agendadas cuja data ja chegou e recalcula as faturas/limite afetados.

    Parcelas nascem "scheduled" (exceto a 1a) porque sao criadas todas de uma vez no momento
    da compra. Sem isso elas ficariam "scheduled" para sempre, mesmo depois de vencidas.
    """
    due = Transaction.query.filter(
        Transaction.user_id == user_id,
        Transaction.status == "scheduled",
        Transaction.installment_plan_id.isnot(None),
        Transaction.date <= dt.date.today(),
    ).all()
    if not due:
        return

    touched_invoices = {}
    touched_plans = {}
    touched_cards = {}
    for tx in due:
        tx.status = "confirmed"
        if tx.credit_card_invoice_id:
            touched_invoices[tx.credit_card_invoice_id] = tx.credit_card_invoice
        if tx.installment_plan_id:
            touched_plans[tx.installment_plan_id] = tx.installment_plan

    db.session.flush()
    for invoice in touched_invoices.values():
        if invoice:
            recalc_invoice_total(invoice)
    for plan in touched_plans.values():
        if plan:
            mark_installment_plan_completed_if_done(plan)
            touched_cards[plan.credit_card_id] = plan.credit_card

    db.session.flush()
    for card in touched_cards.values():
        if card:
            recalc_credit_card_used_amount(card)


def apply_transaction_side_effects(transaction: Transaction, account: Account):
    """Recalcula saldo da conta e, se for cartao, fatura + limite usado."""
    recalc_account_balance(account)

    if transaction.payment_method == "credit" and transaction.credit_card_invoice_id:
        invoice = db.session.get(CreditCardInvoice, transaction.credit_card_invoice_id)
        if invoice:
            recalc_invoice_total(invoice)
            recalc_credit_card_used_amount(invoice.credit_card)

    if transaction.is_invoice_payment and transaction.invoice_payment_for_id:
        invoice = db.session.get(CreditCardInvoice, transaction.invoice_payment_for_id)
        if invoice:
            recalc_invoice_paid_amount(invoice)
            recalc_credit_card_used_amount(invoice.credit_card)


def delete_account_cascade(account):
    """Apaga a conta com tudo que depende dela (lancamentos, recorrentes, ativos),
    soltando as referencias que outras contas e as divisoes entre amigos guardam."""
    account_tx_ids = db.session.query(Transaction.id).filter(Transaction.account_id == account.id)

    # A contraparte de uma transferencia (em outra conta) aponta para a
    # transacao que vai sumir: so' desfaz o vinculo, o lancamento dela fica.
    Transaction.query.filter(
        Transaction.transfer_pair_id.in_(account_tx_ids), Transaction.account_id != account.id
    ).update({"transfer_pair_id": None}, synchronize_session=False)

    # Compras/vendas e proventos guardam FK para as transacoes da conta de
    # investimento: precisam sair antes (senao o banco recusa a exclusao).
    if account.investment_account is not None:
        asset_ids = db.session.query(Asset.id).filter(Asset.investment_account_id == account.investment_account.id)
        Dividend.query.filter(Dividend.asset_id.in_(asset_ids)).delete(synchronize_session=False)
        DividendSchedule.query.filter(DividendSchedule.asset_id.in_(asset_ids)).delete(synchronize_session=False)
        AssetTransaction.query.filter(AssetTransaction.asset_id.in_(asset_ids)).delete(synchronize_session=False)

    # Despesas/acertos entre amigos so' guardam a conta usada para pagar/receber:
    # o acerto em si continua valendo, so' perde essa referencia.
    SharedExpense.query.filter(SharedExpense.payer_account_id == account.id).update(
        {"payer_account_id": None}, synchronize_session=False
    )
    Settlement.query.filter(Settlement.payer_account_id == account.id).update(
        {"payer_account_id": None}, synchronize_session=False
    )
    Settlement.query.filter(Settlement.receiver_account_id == account.id).update(
        {"receiver_account_id": None}, synchronize_session=False
    )

    Transaction.query.filter_by(user_id=account.user_id, account_id=account.id).delete(synchronize_session=False)
    RecurringTransaction.query.filter_by(user_id=account.user_id, account_id=account.id).delete(
        synchronize_session=False
    )
    db.session.expire_all()
    db.session.delete(account)


def balance_as_of(account, as_of):
    """Saldo da conta (fora do cartao) no fim do dia `as_of`."""
    if account.opening_balance_date > as_of:
        return Decimal("0")
    rows = (
        db.session.query(Transaction.type, db.func.coalesce(db.func.sum(Transaction.amount), 0))
        .filter(
            Transaction.account_id == account.id,
            Transaction.payment_method != "credit",
            Transaction.status == "confirmed",
            Transaction.date <= as_of,
            Transaction.date >= account.opening_balance_date,
        )
        .group_by(Transaction.type)
        .all()
    )
    totals = {t: v for t, v in rows}
    return account.opening_balance + totals.get("income", Decimal("0")) - totals.get("expense", Decimal("0"))
