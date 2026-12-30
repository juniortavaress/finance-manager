"""Permissoes das rotas: quem pode ver, editar e apagar o que. Usa o banco local
(DATABASE_URL) e desfaz tudo no fim: os commits das rotas viram flush."""

import datetime as dt
import os
import unittest
import uuid
from decimal import Decimal
from unittest import mock

DATABASE_URL = os.environ.get("DATABASE_URL")


@unittest.skipUnless(DATABASE_URL, "DATABASE_URL nao definido: testes com banco pulados")
class RouteTestCase(unittest.TestCase):
    """Base: app com contexto proprio, commits viram flush e rollback no tearDown."""

    @classmethod
    def setUpClass(cls):
        from app import create_app

        cls.app = create_app()
        cls.app.config["TESTING"] = True

    def setUp(self):
        from app.core.extensions import db

        self.ctx = self.app.app_context()
        self.ctx.push()
        self.db = db
        self.tag = uuid.uuid4().hex[:8]
        self.seq = 0
        patcher = mock.patch.object(db.session, "commit", db.session.flush)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.client = self.app.test_client()

    def tearDown(self):
        self.db.session.rollback()
        self.db.session.remove()
        self.ctx.pop()

    def make_user(self, name="Teste"):
        from app.models import User

        self.seq += 1
        u = User(name=name, email=f"perm-{self.tag}-{self.seq}@example.invalid", password_hash="x")
        self.db.session.add(u)
        self.db.session.flush()
        return u

    def auth(self, user):
        from app.services.auth.auth_service import issue_token

        return {"Authorization": f"Bearer {issue_token(user)}"}

    def make_account(self, user):
        from app.models import Account, Bank

        bank = Bank(user_id=user.id, name="Banco teste")
        self.db.session.add(bank)
        self.db.session.flush()
        acc = Account(
            user_id=user.id,
            bank_id=bank.id,
            type="checking",
            name="Conta teste",
            opening_balance_date=dt.date(2026, 1, 1),
        )
        self.db.session.add(acc)
        self.db.session.flush()
        return acc


class PayOpenInvoiceTests(RouteTestCase):
    def test_open_invoice_can_be_paid_and_still_receive_purchases(self):
        from app.models import Account, Category, CreditCard

        user = self.make_user()
        checking = self.make_account(user)
        card_account = Account(
            user_id=user.id, bank_id=checking.bank_id, type="credit_card", name="Cartao",
            opening_balance_date=dt.date(2026, 1, 1),
        )
        category = Category(user_id=user.id, name="Compras", kind="expense")
        self.db.session.add_all([card_account, category])
        self.db.session.flush()
        card = CreditCard(account_id=card_account.id, credit_limit=Decimal("1000"), closing_day=28, due_day=5)
        self.db.session.add(card)
        self.db.session.flush()
        headers = self.auth(user)

        def buy(amount):
            res = self.client.post("/api/transactions/", headers=headers, json={
                "description": "Compra", "amount": amount, "type": "expense", "payment_method": "credit",
                "account_id": str(card_account.id), "category_id": str(category.id), "date": "2999-01-10",
            })
            self.assertEqual(res.status_code, 201, res.get_json())

        def invoice():
            res = self.client.get(f"/api/credit-cards/{card.id}/invoices", headers=headers)
            return res.get_json()["invoices"][0]

        def pay():
            res = self.client.post(
                f"/api/credit-cards/{card.id}/invoices/{invoice()['id']}/pay",
                headers=headers, json={"account_id": str(checking.id)},
            )
            self.assertEqual(res.status_code, 200, res.get_json())
            return res.get_json()["transaction"]["amount"]

        buy(200)
        self.assertEqual(invoice()["status"], "open")
        self.assertEqual(pay(), 200)
        self.assertEqual(invoice()["outstanding_amount"], 0)

        buy(50)
        self.assertEqual(invoice()["outstanding_amount"], 50)
        self.assertEqual(pay(), 50)
        self.assertEqual(invoice()["paid_amount"], 250)


class SharedExpensePermissionTests(RouteTestCase):
    def setUp(self):
        super().setUp()
        from app.models import Category, ExpenseParticipant, Group, GroupMember, SharedExpense, Transaction

        self.creator, self.payer, self.other = (self.make_user(n) for n in ("Cria", "Paga", "Outro"))
        group = Group(name="grupo", created_by=self.creator.id)
        self.db.session.add(group)
        self.db.session.flush()
        for u in (self.creator, self.payer, self.other):
            self.db.session.add(GroupMember(group_id=group.id, user_id=u.id))

        account = self.make_account(self.payer)
        cat = Category(user_id=self.payer.id, name="Divididas", kind="expense")
        self.db.session.add(cat)
        self.db.session.flush()
        self.tx = Transaction(
            user_id=self.payer.id, account_id=account.id, category_id=cat.id, description="Jantar",
            amount=Decimal("90"), type="expense", date=dt.date(2026, 12, 1), payment_method="debit",
        )
        self.db.session.add(self.tx)
        self.db.session.flush()

        self.expense = SharedExpense(
            group_id=group.id, description="Jantar", total_amount=Decimal("90"), date=dt.date(2026, 12, 1),
            paid_by_id=self.payer.id, created_by=self.creator.id, transaction_id=self.tx.id,
        )
        self.db.session.add(self.expense)
        self.db.session.flush()
        for u in (self.creator, self.payer, self.other):
            self.db.session.add(ExpenseParticipant(shared_expense_id=self.expense.id, user_id=u.id, share_amount=Decimal("30")))
        self.db.session.flush()
        self.url = f"/api/shared-expenses/{self.expense.id}"

    def test_member_who_did_not_create_or_pay_cannot_edit_or_delete(self):
        r = self.client.patch(self.url, json={"description": "x"}, headers=self.auth(self.other))
        self.assertEqual(r.status_code, 403)
        r = self.client.delete(self.url, headers=self.auth(self.other))
        self.assertEqual(r.status_code, 403)

    def test_creator_cannot_change_amount_of_payer_bank_entry(self):
        r = self.client.patch(self.url, json={"total_amount": 120}, headers=self.auth(self.creator))
        self.assertEqual(r.status_code, 403)
        r = self.client.patch(self.url, json={"description": "Jantar sexta"}, headers=self.auth(self.creator))
        self.assertEqual(r.status_code, 200)

    def test_creator_deleting_keeps_payer_bank_entry(self):
        from app.models import SharedExpense, Transaction

        tx_id = self.tx.id
        r = self.client.delete(self.url, headers=self.auth(self.creator))
        self.assertEqual(r.status_code, 200)
        self.assertIsNone(self.db.session.get(SharedExpense, self.expense.id))
        self.assertIsNotNone(self.db.session.get(Transaction, tx_id))

    def test_payer_deleting_removes_own_bank_entry(self):
        from app.models import Transaction

        tx_id = self.tx.id
        r = self.client.delete(self.url, headers=self.auth(self.payer))
        self.assertEqual(r.status_code, 200)
        self.db.session.expire_all()
        self.assertIsNone(self.db.session.get(Transaction, tx_id))

    def test_outsider_gets_404(self):
        stranger = self.make_user("Fora")
        r = self.client.delete(self.url, headers=self.auth(stranger))
        self.assertEqual(r.status_code, 404)


class RateLimitTests(RouteTestCase):
    """O limite fica no banco (vale para todos os processos) e e por IP + email."""

    def setUp(self):
        super().setUp()
        self.email = f"rl-{self.tag}@example.invalid"
        self.ips = [f"10.{self.seq}.{int(self.tag[:2], 16)}.{i}" for i in (1, 2)]

    def tearDown(self):
        from sqlalchemy import text

        with self.db.engine.begin() as conn:
            conn.execute(text("DELETE FROM rate_limits WHERE key LIKE :k"), {"k": f"%{self.tag}%"})
            for ip in self.ips:
                conn.execute(text("DELETE FROM rate_limits WHERE key = :k"), {"k": f"login-ip:{ip}"})
        super().tearDown()

    def login(self, ip):
        return self.client.post(
            "/api/auth/login", json={"email": self.email, "password": "errada"}, headers={"X-Forwarded-For": ip}
        )

    def test_wrong_password_from_one_ip_does_not_lock_others(self):
        from app.routes.auth.auth import LOGIN_MAX_ATTEMPTS

        for _ in range(LOGIN_MAX_ATTEMPTS):
            self.assertEqual(self.login(self.ips[0]).status_code, 401)
        self.assertEqual(self.login(self.ips[0]).status_code, 429)
        self.assertEqual(self.login(self.ips[1]).status_code, 401)

    def test_forged_forwarded_for_is_ignored(self):
        """So o ultimo salto (posto pelo proxy) conta: o cliente nao escolhe o proprio IP."""
        from app.routes.auth.auth import LOGIN_MAX_ATTEMPTS

        for i in range(LOGIN_MAX_ATTEMPTS):
            self.assertEqual(self.login(f"1.2.3.{i}, {self.ips[0]}").status_code, 401)
        self.assertEqual(self.login(f"9.9.9.9, {self.ips[0]}").status_code, 429)


class ProfileAndInviteTests(RouteTestCase):
    def test_avatar_url_cannot_be_set_by_hand(self):
        user = self.make_user()
        r = self.client.patch("/api/auth/me", json={"avatar_url": "https://evil.example/x.png"}, headers=self.auth(user))
        self.assertEqual(r.status_code, 200)
        self.assertIsNone(r.get_json()["user"]["avatar_url"])

    def test_avatar_stays_on_local_disk_without_supabase(self):
        import tempfile

        user = self.make_user()
        png = b"\x89PNG\r\n\x1a\n" + b"0" * 64
        with tempfile.TemporaryDirectory() as tmp, \
                mock.patch.dict(self.app.config, {"DATA_DIR": tmp}), \
                mock.patch.dict(os.environ, {"FLASK_DEBUG": "1"}), \
                mock.patch.dict(os.environ, {}, clear=False) as env:
            env.pop("SUPABASE_SERVICE_KEY", None)
            r = self.client.put("/api/auth/me/avatar", data=png, headers=self.auth(user))
            self.assertEqual(r.status_code, 200)
            url = r.get_json()["user"]["avatar_url"]
            self.assertTrue(url.startswith(f"/api/auth/avatars/{user.id}/"))
            self.assertEqual(self.client.get(url).data, png)
            self.assertEqual(self.client.get(f"/api/auth/avatars/{user.id}/..%2F..%2Fx.png").status_code, 404)

            self.client.delete("/api/auth/me/avatar", headers=self.auth(user))
            self.assertEqual(os.listdir(os.path.join(tmp, "avatars", str(user.id))), [])

    def test_currency_must_be_supported(self):
        user = self.make_user()
        r = self.client.patch("/api/auth/me", json={"currency_default": "<b>X</b>"}, headers=self.auth(user))
        self.assertEqual(r.status_code, 400)
        r = self.client.patch("/api/auth/me", json={"currency_default": "usd"}, headers=self.auth(user))
        self.assertEqual(r.get_json()["user"]["currency_default"], "USD")

    def test_body_too_large_is_rejected(self):
        user = self.make_user()
        big = {"name": "x" * (3 * 1024 * 1024)}
        r = self.client.patch("/api/auth/me", json=big, headers=self.auth(user))
        self.assertEqual(r.status_code, 413)

    def test_expired_group_invite_is_refused_and_can_be_renewed(self):
        from app.models import Group, GroupMember

        owner = self.make_user("Dono")
        group = Group(name="g", created_by=owner.id, invite_enabled=True)
        group.new_invite()
        self.db.session.add(group)
        self.db.session.flush()
        self.db.session.add(GroupMember(group_id=group.id, user_id=owner.id))
        self.db.session.flush()
        token = group.invite_token
        self.assertEqual(self.client.get(f"/api/groups/invite/{token}").status_code, 200)

        group.invite_expires_at = dt.datetime(2020, 1, 1, tzinfo=dt.timezone.utc)
        self.db.session.flush()
        self.assertEqual(self.client.get(f"/api/groups/invite/{token}").status_code, 404)

        r = self.client.patch(f"/api/groups/{group.id}", json={"regenerate_invite": True}, headers=self.auth(owner))
        self.assertEqual(r.status_code, 200)
        new_token = r.get_json()["group"]["invite_token"]
        self.assertNotEqual(new_token, token)
        self.assertEqual(self.client.get(f"/api/groups/invite/{new_token}").status_code, 200)


class EmailFlowTests(RouteTestCase):
    """Cadastro so entra depois de confirmar o e-mail; conta "sem conta" so e assumida assim."""

    def setUp(self):
        super().setUp()
        self.sent = []
        patcher = mock.patch(
            "app.services.auth.account_email_service.send_email",
            side_effect=lambda to, subject, title, lines, label, link: self.sent.append((to, subject, link)),
        )
        patcher.start()
        self.addCleanup(patcher.stop)
        self.email = f"mail-{self.tag}@example.invalid"
        self.ip = {"X-Forwarded-For": f"10.99.{self.seq}.{int(self.tag[:2], 16)}"}

    def tearDown(self):
        from sqlalchemy import text

        with self.db.engine.begin() as conn:
            conn.execute(text("DELETE FROM rate_limits WHERE key LIKE :k OR key LIKE :ip"), {"k": f"%{self.tag}%", "ip": "%10.99.%"})
        super().tearDown()

    def token_from_last_email(self):
        from urllib.parse import parse_qs, urlparse

        return parse_qs(urlparse(self.sent[-1][2]).query)["token"][0]

    def register(self, password="senha-boa-1", name="Nova"):
        return self.client.post(
            "/api/auth/register", json={"name": name, "email": self.email, "password": password}, headers=self.ip
        )

    def login(self, password="senha-boa-1"):
        return self.client.post("/api/auth/login", json={"email": self.email, "password": password}, headers=self.ip)

    def test_signup_requires_email_confirmation(self):
        self.assertEqual(self.register().status_code, 202)
        r = self.login()
        self.assertEqual(r.status_code, 403)
        self.assertEqual(r.get_json()["code"], "email_not_verified")

        r = self.client.post("/api/auth/verify-email", json={"token": self.token_from_last_email()}, headers=self.ip)
        self.assertEqual(r.status_code, 200)
        self.assertIn("token", r.get_json())
        self.assertEqual(self.login().status_code, 200)

    def test_existing_account_gets_same_answer_and_a_warning_email(self):
        self.register()
        self.client.post("/api/auth/verify-email", json={"token": self.token_from_last_email()}, headers=self.ip)
        r = self.register(password="outra-senha-2")
        self.assertEqual(r.status_code, 202)
        self.assertEqual(self.sent[-1][1], "Você já tem uma conta")
        self.assertEqual(self.login().status_code, 200)

    def test_placeholder_is_only_taken_over_after_confirmation(self):
        from app.models import User
        from app.services.auth.auth_service import hash_password

        ph = User(name="Adicionado", email=self.email, is_placeholder=True, password_hash=hash_password("x" * 20))
        self.db.session.add(ph)
        self.db.session.flush()

        self.register(name="Dono de verdade")
        self.assertTrue(ph.is_placeholder)
        self.assertEqual(self.login().status_code, 403)
        first_link = self.token_from_last_email()

        # Outro cadastro com o mesmo e-mail invalida o link anterior.
        self.register(password="senha-outra-3")
        r = self.client.post("/api/auth/verify-email", json={"token": first_link}, headers=self.ip)
        self.assertEqual(r.status_code, 400)

        r = self.client.post("/api/auth/verify-email", json={"token": self.token_from_last_email()}, headers=self.ip)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.get_json()["user"]["id"], str(ph.id))
        self.assertFalse(ph.is_placeholder)

    def test_password_reset_link_works_once(self):
        user = self.make_user()
        user.email = self.email
        self.db.session.flush()

        self.assertEqual(self.client.post("/api/auth/forgot-password", json={"email": self.email}, headers=self.ip).status_code, 200)
        token = self.token_from_last_email()
        r = self.client.post("/api/auth/reset-password", json={"token": token, "password": "nova-senha-9"}, headers=self.ip)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(self.login("nova-senha-9").status_code, 200)
        r = self.client.post("/api/auth/reset-password", json={"token": token, "password": "outra-senha-8"}, headers=self.ip)
        self.assertEqual(r.status_code, 400)

    def test_forgot_password_does_not_reveal_unknown_email(self):
        r = self.client.post("/api/auth/forgot-password", json={"email": f"ninguem-{self.tag}@example.invalid"}, headers=self.ip)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(self.sent, [])


class HealthTests(RouteTestCase):
    def test_health_is_public_and_not_cached(self):
        r = self.client.get("/api/health")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.get_json(), {"status": "ok"})
        self.assertEqual(r.headers["Cache-Control"], "no-store")


if __name__ == "__main__":
    unittest.main()
