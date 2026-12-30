"""Visao anual: Dashboard (/dashboard/insights/year) e conta corrente (/accounts/yearly)."""

import datetime as dt
from decimal import Decimal

from tests.test_permissions import RouteTestCase

LAST_YEAR = dt.date.today().year - 1


class YearlyViewsTests(RouteTestCase):
    def setUp(self):
        super().setUp()
        from app.models import Account, Category

        self.user = self.make_user()
        self.checking = self.make_account(self.user)
        self.category = Category(user_id=self.user.id, name="Geral", kind="expense")
        self.broker = Account(
            user_id=self.user.id,
            bank_id=self.checking.bank_id,
            type="investment",
            name="Corretora",
            opening_balance_date=dt.date(2020, 1, 1),
        )
        self.db.session.add_all([self.category, self.broker])
        self.db.session.flush()

    def add(self, amount, tx_type, date, account=None, **extra):
        from app.models import Transaction

        tx = Transaction(
            user_id=self.user.id,
            account_id=(account or self.checking).id,
            category_id=self.category.id,
            description=extra.pop("description", "Teste"),
            amount=Decimal(amount),
            type=tx_type,
            date=date,
            payment_method="pix",
            status="confirmed",
            **extra,
        )
        self.db.session.add(tx)
        self.db.session.flush()
        return tx

    def invest(self, amount, date):
        out = self.add(amount, "expense", date, is_transfer=True)
        into = self.add(amount, "income", date, account=self.broker, is_transfer=True, transfer_pair_id=out.id)
        out.transfer_pair_id = into.id
        self.db.session.flush()

    def fill(self):
        from app.services.accounts.finance_service import recalc_account_balance

        self.add("500", "income", dt.date(LAST_YEAR - 1, 12, 10))
        self.add("1000", "income", dt.date(LAST_YEAR, 1, 5))
        self.add("300", "expense", dt.date(LAST_YEAR, 1, 20))
        self.invest("200", dt.date(LAST_YEAR, 2, 3))
        self.add("50", "income", dt.date(LAST_YEAR, 3, 1), is_transfer=True)
        self.add("70", "expense", dt.date(LAST_YEAR + 1, 1, 1))
        recalc_account_balance(self.checking)
        self.db.session.flush()

    def get(self, path, user=None):
        res = self.client.get(path, headers=self.auth(user or self.user))
        self.assertEqual(res.status_code, 200)
        return res.get_json()

    def test_checking_year_closes_with_the_account_balance(self):
        self.fill()
        for query in ("", f"&bank_id={self.checking.bank_id}"):
            data = self.get(f"/api/accounts/yearly?year={LAST_YEAR}{query}")
            self.assertEqual(data["opening"], 500)
            self.assertEqual([m["balance"] for m in data["months"][:3]], [1200, 1000, 1050])
            self.assertEqual(data["months"][-1]["balance"], 1050)
            self.assertEqual(data["months"][1]["invested"], 200)
            self.assertEqual(data["months"][2]["transfers"], 50)
        self.assertEqual(self.get(f"/api/accounts/yearly?year={LAST_YEAR + 1}")["opening"], 1050)

    def test_checking_year_of_another_user_is_empty(self):
        self.fill()
        data = self.get(f"/api/accounts/yearly?year={LAST_YEAR}&bank_id={self.checking.bank_id}", self.make_user())
        self.assertEqual(data["opening"], 0)
        self.assertTrue(all(m["income"] == 0 for m in data["months"]))

    def test_dashboard_year_sums_months_and_compares_with_the_previous(self):
        self.fill()
        data = self.get(f"/api/dashboard/insights/year?year={LAST_YEAR}")
        self.assertEqual(len(data["months"]), 12)
        self.assertEqual(sum(m["income"] for m in data["months"]), 1000)
        self.assertEqual(sum(m["expense"] for m in data["months"]), 300)
        self.assertEqual(sum(m["invested"] for m in data["months"]), 200)
        self.assertEqual(data["previous"], {"income": 500, "expense": 0, "invested": 0})
        self.assertEqual([(c["total"], c["previous"]) for c in data["categories"]], [(300, 0)])

    def test_dashboard_year_without_history_has_no_previous(self):
        self.assertIsNone(self.get(f"/api/dashboard/insights/year?year={LAST_YEAR}")["previous"])


del RouteTestCase  # senao o pytest roda a base de novo aqui
