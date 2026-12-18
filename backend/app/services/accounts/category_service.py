"""Categorias do sistema: ficam arquivadas (fora das listas do usuario) e sao
criadas na primeira vez que o app precisa delas para classificar um lancamento
automatico (transferencia, dividendo, pagamento de fatura, despesa dividida)."""

from app.core.extensions import db
from app.models import Category

TRANSFER_CATEGORY_NAME = "Transferência entre contas"
DIVIDEND_CATEGORY_NAME = "Investimentos"
PAYMENT_CATEGORY_NAME = "Pagamento de fatura"
SHARED_EXPENSE_CATEGORY_NAME = "Despesas compartilhadas"


def _system_category(user_id, name, icon, color_hex, kind):
    category = Category.query.filter_by(user_id=user_id, name=name, archived=True).first()
    if category is None:
        category = Category(user_id=user_id, name=name, icon=icon, color_hex=color_hex, kind=kind, archived=True)
        db.session.add(category)
        db.session.flush()
    return category


def get_or_create_transfer_category(user_id):
    return _system_category(user_id, TRANSFER_CATEGORY_NAME, "\U0001F501", "#8B9A97", "both")


def get_or_create_dividend_category(user_id):
    return _system_category(user_id, DIVIDEND_CATEGORY_NAME, "\U0001F4B0", "#C0912F", "income")


def get_or_create_payment_category(user_id):
    return _system_category(user_id, PAYMENT_CATEGORY_NAME, "\U0001F4B3", "#8B9A97", "expense")


def get_or_create_shared_expense_category(user_id):
    return _system_category(user_id, SHARED_EXPENSE_CATEGORY_NAME, "\U0001F465", "#8B9A97", "expense")
