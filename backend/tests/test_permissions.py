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
        from app.extensions import db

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
        from app.services.auth_service import issue_token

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
        from app.routes.auth import LOGIN_MAX_ATTEMPTS

        for _ in range(LOGIN_MAX_ATTEMPTS):
            self.assertEqual(self.login(self.ips[0]).status_code, 401)
        self.assertEqual(self.login(self.ips[0]).status_code, 429)
        self.assertEqual(self.login(self.ips[1]).status_code, 401)

    def test_forged_forwarded_for_is_ignored(self):
        """So o ultimo salto (posto pelo proxy) conta: o cliente nao escolhe o proprio IP."""
        from app.routes.auth import LOGIN_MAX_ATTEMPTS

        for i in range(LOGIN_MAX_ATTEMPTS):
            self.assertEqual(self.login(f"1.2.3.{i}, {self.ips[0]}").status_code, 401)
        self.assertEqual(self.login(f"9.9.9.9, {self.ips[0]}").status_code, 429)


class ProfileAndInviteTests(RouteTestCase):
    def test_avatar_url_cannot_be_set_by_hand(self):
        user = self.make_user()
        r = self.client.patch("/api/auth/me", json={"avatar_url": "https://evil.example/x.png"}, headers=self.auth(user))
        self.assertEqual(r.status_code, 200)
        self.assertIsNone(r.get_json()["user"]["avatar_url"])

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


if __name__ == "__main__":
    unittest.main()
