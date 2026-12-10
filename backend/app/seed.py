import datetime as dt
from decimal import Decimal

from app.extensions import db
from app.models import (
    Account,
    Asset,
    AssetTransaction,
    Bank,
    Category,
    CreditCard,
    ExpenseParticipant,
    Friendship,
    Group,
    GroupMember,
    InvestmentAccount,
    SharedExpense,
    Transaction,
    User,
)
from app.services.auth_service import hash_password
from app.services.finance_service import (
    apply_transaction_side_effects,
    get_or_create_invoice,
    invoice_month_for_date,
    recalc_account_balance,
    recalc_credit_card_used_amount,
    recalc_invoice_total,
)
from app.services.split_service import split_equal
from app.services.category_service import get_or_create_shared_expense_category

DEFAULT_EXPENSE_CATEGORIES = [
    ("Alimentacao", "\U0001F6D2", "#C0912F"),
    ("Moradia", "\U0001F3E0", "#0F5C5C"),
    ("Transporte", "\U0001F697", "#A6432C"),
    ("Estudos/Trabalho", "\U0001F4BB", "#3D7A8C"),
    ("Restaurantes", "\U0001F37D️", "#7A4FE0"),
    ("Saude", "➕", "#8B9A97"),
    ("Lazer", "\U0001F3AC", "#D97757"),
]

DEFAULT_INCOME_CATEGORIES = [
    ("Salario", "\U0001F4B0", "#0F5C5C"),
    ("Freelance", "\U0001F4BC", "#C0912F"),
    ("Outras receitas", "✨", "#8B9A97"),
]


def seed_default_categories_for_user(user_id):
    """Cria as categorias padrao (template) ja atribuidas a um usuario especifico."""
    for name, icon, color in DEFAULT_EXPENSE_CATEGORIES:
        db.session.add(Category(user_id=user_id, name=name, icon=icon, color_hex=color, kind="expense"))
    for name, icon, color in DEFAULT_INCOME_CATEGORIES:
        db.session.add(Category(user_id=user_id, name=name, icon=icon, color_hex=color, kind="income"))
    db.session.flush()


def seed_demo_user():
    """Cria o usuario junior@gmail.com com dados de exemplo, se ainda nao existir."""
    user = User.query.filter_by(email="junior@gmail.com").first()
    if user:
        maria = seed_second_demo_user()
        junior_account = Account.query.filter_by(user_id=user.id, type="checking").first()
        if junior_account:
            seed_friends_demo_data(user, maria, junior_account, dt.date.today())
        db.session.commit()
        return user

    user = User(name="Junior", email="junior@gmail.com", password_hash=hash_password("123456"), currency_default="BRL")
    db.session.add(user)
    db.session.flush()

    seed_default_categories_for_user(user.id)
    cat_by_name = {c.name: c for c in Category.query.filter_by(user_id=user.id).all()}

    today = dt.date.today()
    account_open_date = today.replace(day=1) - dt.timedelta(days=150)

    banks_data = [
        {"name": "Itau", "color": "#0F5C5C", "checking": Decimal("6320.10"), "limit": Decimal("8000"),
         "closing_day": 22, "due_day": 5, "invest": Decimal("12500")},
        {"name": "Nubank", "color": "#7A4FE0", "checking": Decimal("4108.80"), "limit": Decimal("5000"),
         "closing_day": 28, "due_day": 8, "invest": Decimal("9800")},
        {"name": "Banco do Brasil", "color": "#C0912F", "checking": Decimal("3900.00"), "limit": Decimal("4000"),
         "closing_day": 15, "due_day": 22, "invest": Decimal("10112.50")},
    ]

    banks = {}
    checking_accounts = {}
    credit_cards = {}
    invest_accounts = {}

    for bd in banks_data:
        bank = Bank(user_id=user.id, name=bd["name"], color_hex=bd["color"])
        db.session.add(bank)
        db.session.flush()
        banks[bd["name"]] = bank

        checking = Account(
            user_id=user.id,
            bank_id=bank.id,
            type="checking",
            name=f"Conta corrente {bd['name']}",
            balance=bd["checking"],
            opening_balance=bd["checking"],
            opening_balance_date=account_open_date,
        )
        db.session.add(checking)
        db.session.flush()
        checking_accounts[bd["name"]] = checking

        card_account = Account(
            user_id=user.id,
            bank_id=bank.id,
            type="credit_card",
            name=f"Cartao {bd['name']}",
            balance=0,
            opening_balance=0,
            opening_balance_date=account_open_date,
        )
        db.session.add(card_account)
        db.session.flush()

        credit_card = CreditCard(
            account_id=card_account.id,
            credit_limit=bd["limit"],
            used_amount=0,
            closing_day=bd["closing_day"],
            due_day=bd["due_day"],
        )
        db.session.add(credit_card)
        db.session.flush()
        credit_cards[bd["name"]] = credit_card

        invest_account_wrapper = Account(
            user_id=user.id,
            bank_id=bank.id,
            type="investment",
            name=f"Investimentos {bd['name']}",
            balance=bd["invest"],
            opening_balance=bd["invest"],
            opening_balance_date=account_open_date,
        )
        db.session.add(invest_account_wrapper)
        db.session.flush()
        investment_account = InvestmentAccount(account_id=invest_account_wrapper.id)
        db.session.add(investment_account)
        db.session.flush()
        invest_accounts[bd["name"]] = investment_account

    db.session.flush()

    def add_debit_tx(bank_name, desc, cat_name, amount, tx_type, days_ago):
        account = checking_accounts[bank_name]
        tx = Transaction(
            user_id=user.id,
            account_id=account.id,
            category_id=cat_by_name[cat_name].id,
            description=desc,
            amount=Decimal(str(amount)),
            type=tx_type,
            date=today - dt.timedelta(days=days_ago),
            payment_method="debit",
            status="confirmed",
        )
        db.session.add(tx)
        return tx

    def add_credit_tx(bank_name, desc, cat_name, amount, days_ago):
        account = None
        for acc in Account.query.filter_by(user_id=user.id, bank_id=banks[bank_name].id, type="credit_card"):
            account = acc
        credit_card = credit_cards[bank_name]
        purchase_date = today - dt.timedelta(days=days_ago)
        ref_month = invoice_month_for_date(credit_card, purchase_date)
        invoice = get_or_create_invoice(credit_card, ref_month)
        tx = Transaction(
            user_id=user.id,
            account_id=account.id,
            category_id=cat_by_name[cat_name].id,
            description=desc,
            amount=Decimal(str(amount)),
            type="expense",
            date=purchase_date,
            payment_method="credit",
            status="confirmed",
            credit_card_invoice_id=invoice.id,
        )
        db.session.add(tx)
        return tx, invoice

    add_debit_tx("Nubank", "Salario", "Salario", 8900.00, "income", 3)
    add_debit_tx("Itau", "Aluguel", "Moradia", 1650.00, "expense", 3)
    add_debit_tx("Nubank", "Uber", "Transporte", 32.90, "expense", 4)
    add_debit_tx("Banco do Brasil", "Restaurante Sushi", "Restaurantes", 118.00, "expense", 5)
    add_debit_tx("Itau", "Supermercado Pao de Acucar", "Alimentacao", 284.50, "expense", 1)
    add_debit_tx("Nubank", "Farmacia", "Saude", 89.90, "expense", 6)
    add_debit_tx("Itau", "Curso online", "Estudos/Trabalho", 120.00, "expense", 10)

    for bank_name, desc, cat, amount, days_ago in [
        ("Itau", "Posto de gasolina", "Transporte", 180.00, 8),
        ("Nubank", "Cinema", "Lazer", 64.00, 12),
        ("Banco do Brasil", "Livraria", "Estudos/Trabalho", 95.00, 14),
    ]:
        add_credit_tx(bank_name, desc, cat, amount, days_ago)

    for account in checking_accounts.values():
        recalc_account_balance(account)
    for bank_name, credit_card in credit_cards.items():
        for invoice in credit_card.invoices:
            recalc_invoice_total(invoice)
        recalc_credit_card_used_amount(credit_card)

    # (banco, tipo, codigo, nome, quantidade, preco pago, preco atual, renda fixa)
    invest_tiles = [
        ("Itau", "renda_fixa", None, "Tesouro Selic 2029", 1, 8000, 8412.50, ("pos_fixado", "SELIC", 100)),
        ("Itau", "acoes", "ITSA4", "Itaúsa", 450, 10, 10.44, None),
        ("Nubank", "fundos", None, "Fundo Multimercado XP", 1, 5000, 5012.50, None),
        ("Nubank", "cripto", "BTC", "Bitcoin", 0.01, 480000, 478750, None),
        ("Banco do Brasil", "renda_fixa", None, "CDB BB 110% CDI", 1, 10112.50, 10112.50, ("pos_fixado", "CDI", 110)),
    ]
    bought_on = today - dt.timedelta(days=90)
    for bank_name, asset_type, code, name, quantity, paid, current, fixed in invest_tiles:
        fi_type, indexer, rate = fixed or (None, None, None)
        rate = Decimal(str(rate)) if rate else None
        asset = Asset(
            investment_account_id=invest_accounts[bank_name].id,
            type=asset_type,
            code=code,
            name=name,
            current_unit_price=Decimal(str(current)),
            fixed_income_type=fi_type,
            fixed_income_indexer=indexer,
            fixed_income_rate_pct=rate,
        )
        db.session.add(asset)
        db.session.flush()
        quantity, paid = Decimal(str(quantity)), Decimal(str(paid))
        db.session.add(
            AssetTransaction(
                asset_id=asset.id,
                type="buy",
                date=bought_on,
                quantity=quantity,
                unit_price=paid,
                total_amount=(quantity * paid).quantize(Decimal("0.01")),
                fee_amount=Decimal("0"),
                fixed_income_rate_pct=rate,
            )
        )

    maria = seed_second_demo_user()
    seed_friends_demo_data(user, maria, checking_accounts["Nubank"], today)

    db.session.commit()
    return user


def seed_second_demo_user():
    """Cria a usuaria maria@gmail.com, uma amiga de exemplo com sua propria conta."""
    user = User.query.filter_by(email="maria@gmail.com").first()
    if user:
        return user

    user = User(name="Maria Costa", email="maria@gmail.com", password_hash=hash_password("123456"), currency_default="BRL")
    db.session.add(user)
    db.session.flush()

    seed_default_categories_for_user(user.id)

    bank = Bank(user_id=user.id, name="Nubank", color_hex="#7A4FE0")
    db.session.add(bank)
    db.session.flush()

    account = Account(
        user_id=user.id,
        bank_id=bank.id,
        type="checking",
        name="Conta corrente Nubank",
        balance=Decimal("2200.00"),
        opening_balance=Decimal("2200.00"),
        opening_balance_date=dt.date.today() - dt.timedelta(days=150),
    )
    db.session.add(account)
    db.session.flush()

    return user


def seed_friends_demo_data(junior, maria, junior_account, today):
    """Amizade aceita entre junior e maria, um grupo, e despesas exemplificando os
    tres modos de divisao, para a secao Amigos ter dados de demonstracao."""
    if Friendship.query.filter_by(requester_id=junior.id, addressee_id=maria.id).first():
        return

    friendship = Friendship(
        requester_id=junior.id, addressee_id=maria.id, status="accepted", responded_at=dt.datetime.now(dt.timezone.utc)
    )
    db.session.add(friendship)

    group = Group(name="Ape 302", created_by=junior.id)
    db.session.add(group)
    db.session.flush()
    db.session.add(GroupMember(group_id=group.id, user_id=junior.id))
    db.session.add(GroupMember(group_id=group.id, user_id=maria.id))
    db.session.flush()

    category = get_or_create_shared_expense_category(junior.id)

    # despesa de grupo, split igual, com transacao vinculada na conta do junior
    group_expense = SharedExpense(
        group_id=group.id,
        description="Conta de luz",
        total_amount=Decimal("180.00"),
        date=today - dt.timedelta(days=5),
        paid_by_id=junior.id,
        split_mode="equal",
        created_by=junior.id,
    )
    db.session.add(group_expense)
    db.session.flush()
    shares = split_equal(group_expense.total_amount, [junior.id, maria.id])
    for uid, share in shares.items():
        db.session.add(ExpenseParticipant(shared_expense_id=group_expense.id, user_id=uid, share_amount=share))

    tx = Transaction(
        user_id=junior.id,
        account_id=junior_account.id,
        category_id=category.id,
        description=group_expense.description,
        amount=group_expense.total_amount,
        type="expense",
        date=group_expense.date,
        payment_method="debit",
        status="confirmed",
    )
    db.session.add(tx)
    db.session.flush()
    apply_transaction_side_effects(tx, junior_account)
    group_expense.payer_account_id = junior_account.id
    group_expense.transaction_id = tx.id

    # despesa avulsa entre os dois (fora do grupo), split por valores
    low, high = sorted([junior.id, maria.id], key=str)
    pair_expense = SharedExpense(
        group_id=None,
        friend_user_low_id=low,
        friend_user_high_id=high,
        description="Jantar aniversario",
        total_amount=Decimal("280.00"),
        date=today - dt.timedelta(days=2),
        paid_by_id=maria.id,
        split_mode="value",
        created_by=junior.id,
    )
    db.session.add(pair_expense)
    db.session.flush()
    db.session.add(
        ExpenseParticipant(shared_expense_id=pair_expense.id, user_id=junior.id, share_amount=Decimal("140.00"))
    )
    db.session.add(
        ExpenseParticipant(shared_expense_id=pair_expense.id, user_id=maria.id, share_amount=Decimal("140.00"))
    )

    db.session.flush()
