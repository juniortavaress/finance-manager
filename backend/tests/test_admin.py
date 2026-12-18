"""Testes da area de administracao: so' admin entra, bloqueio derruba a sessao e
ninguem mexe na propria conta por ali.

Roda no banco apontado por DATABASE_URL (as rotas fazem commit): cria usuarios
proprios com e-mails unicos e apaga tudo o que criou no fim. Sem DATABASE_URL, e' pulado.
"""

import datetime as dt
import os
import unittest
import uuid

DATABASE_URL = os.environ.get("DATABASE_URL")


@unittest.skipUnless(DATABASE_URL, "DATABASE_URL nao definido: testes com banco pulados")
class AdminRoutesTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from app import create_app

        cls.app = create_app()

    def setUp(self):
        from app.core.extensions import db
        from app.models import User
        from app.services.auth.auth_service import hash_password

        self.db = db
        self.ctx = self.app.app_context()
        self.ctx.push()
        tag = uuid.uuid4().hex[:8]
        self.password = "senha-de-teste-123"
        self.admin = User(name="Admin T", email=f"admin-{tag}@example.invalid", password_hash=hash_password(self.password), role="admin")
        self.user = User(name="User T", email=f"user-{tag}@example.invalid", password_hash=hash_password(self.password))
        # Contas ja confirmadas pelo e-mail: sem isso o login e recusado.
        for u in (self.admin, self.user):
            u.email_verified_at = dt.datetime.now(dt.timezone.utc)
        db.session.add_all([self.admin, self.user])
        db.session.commit()
        self.ids = [self.admin.id, self.user.id]
        self.client = self.app.test_client()
        # O limite de logins por IP fica no banco: rodar a suite varias vezes seguidas estouraria.
        from app.core.rate_limit import reset

        reset("login-ip:127.0.0.1")

    def tearDown(self):
        from app.models import AdminAuditLog, AuthSession, User, UserAccessDay

        db = self.db
        db.session.rollback()
        AdminAuditLog.query.filter(
            (AdminAuditLog.actor_user_id.in_(self.ids)) | (AdminAuditLog.target_user_id.in_(self.ids))
        ).delete(synchronize_session=False)
        UserAccessDay.query.filter(UserAccessDay.user_id.in_(self.ids)).delete(synchronize_session=False)
        AuthSession.query.filter(AuthSession.user_id.in_(self.ids)).delete(synchronize_session=False)
        User.query.filter(User.id.in_(self.ids)).delete(synchronize_session=False)
        db.session.commit()
        db.session.remove()
        self.ctx.pop()

    def login(self, user):
        r = self.client.post("/api/auth/login", json={"email": user.email, "password": self.password})
        self.assertEqual(r.status_code, 200, r.get_json())
        return {"Authorization": f"Bearer {r.get_json()['token']}"}

    def test_only_admin_reaches_admin_routes(self):
        headers = self.login(self.user)
        self.assertEqual(self.client.get("/api/admin/overview", headers=headers).status_code, 403)
        self.assertEqual(self.client.get("/api/admin/users", headers=headers).status_code, 403)

        admin = self.login(self.admin)
        r = self.client.get("/api/admin/overview?days=7", headers=admin)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(len(r.get_json()["series"]), 7)
        r = self.client.get(f"/api/admin/users?q={self.user.email}", headers=admin)
        self.assertEqual([u["id"] for u in r.get_json()["users"]], [str(self.user.id)])

    def test_login_records_access(self):
        headers = self.login(self.user)
        self.client.get("/api/auth/me", headers=headers)
        admin = self.login(self.admin)
        row = self.client.get(f"/api/admin/users/{self.user.id}", headers=admin).get_json()["user"]
        self.assertIsNotNone(row["last_login_at"])
        self.assertIsNotNone(row["last_seen_at"])
        self.assertEqual(row["access_days_30"], 1)
        self.assertEqual(row["status"], "active")

    def test_block_ends_sessions_and_login(self):
        user_headers = self.login(self.user)
        admin = self.login(self.admin)

        r = self.client.post(f"/api/admin/users/{self.user.id}/block", headers=admin, json={"reason": "teste"})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.get_json()["user"]["status"], "blocked")
        self.assertEqual(self.client.get("/api/auth/me", headers=user_headers).status_code, 401)
        r = self.client.post("/api/auth/login", json={"email": self.user.email, "password": self.password})
        self.assertEqual(r.status_code, 403)

        self.client.post(f"/api/admin/users/{self.user.id}/unblock", headers=admin)
        self.login(self.user)

        actions = [e["action"] for e in self.client.get("/api/admin/audit-log", headers=admin).get_json()["entries"][:2]]
        self.assertEqual(actions, ["user.unblock", "user.block"])

    def test_admin_cannot_act_on_self(self):
        admin = self.login(self.admin)
        me = f"/api/admin/users/{self.admin.id}"
        self.assertEqual(self.client.patch(me, headers=admin, json={"role": "user_l1"}).status_code, 400)
        self.assertEqual(self.client.post(f"{me}/block", headers=admin).status_code, 400)
        self.assertEqual(self.client.delete(me, headers=admin).status_code, 400)

    def test_role_change_and_delete(self):
        admin = self.login(self.admin)
        target = f"/api/admin/users/{self.user.id}"
        self.assertEqual(self.client.patch(target, headers=admin, json={"role": "dono"}).status_code, 400)
        r = self.client.patch(target, headers=admin, json={"role": "admin"})
        self.assertEqual(r.get_json()["user"]["role"], "admin")
        self.assertTrue(self.client.get("/api/auth/me", headers=self.login(self.user)).get_json()["user"]["is_admin"])

        self.assertEqual(self.client.delete(target, headers=admin).status_code, 200)
        self.assertEqual(self.client.get(target, headers=admin).status_code, 404)
