"""Testes do cookie de sessao: o login grava um cookie httpOnly, o cookie autentica,
mudar dados com o cookie exige o header do app (CSRF), sair apaga o cookie e o token
antigo no header (app da versao anterior) e' trocado pelo cookie sem novo login.

Roda no banco apontado por DATABASE_URL (as rotas fazem commit): cria um usuario
proprio e apaga tudo o que criou no fim. Sem DATABASE_URL, e' pulado.
"""

import datetime as dt
import os
import unittest
import uuid

DATABASE_URL = os.environ.get("DATABASE_URL")
APP_HEADER = {"X-Requested-With": "fetch"}


@unittest.skipUnless(DATABASE_URL, "DATABASE_URL nao definido: testes com banco pulados")
class SessionCookieTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from app import create_app

        cls.app = create_app()

    def setUp(self):
        from app.core.extensions import db
        from app.core.rate_limit import reset
        from app.models import User
        from app.services.auth.auth_service import hash_password

        # Fora do modo debug o cookie exige https, e o cliente de teste fala http.
        self.app.debug = True
        self.db = db
        self.ctx = self.app.app_context()
        self.ctx.push()
        self.password = "senha-de-teste-123"
        self.user = User(
            name="Cookie T",
            email=f"cookie-{uuid.uuid4().hex[:8]}@example.invalid",
            password_hash=hash_password(self.password),
            email_verified_at=dt.datetime.now(dt.timezone.utc),
        )
        db.session.add(self.user)
        db.session.commit()
        self.client = self.app.test_client()
        reset("login-ip:127.0.0.1")

    def tearDown(self):
        from app.models import AuthSession, User, UserAccessDay

        db = self.db
        db.session.rollback()
        UserAccessDay.query.filter_by(user_id=self.user.id).delete(synchronize_session=False)
        AuthSession.query.filter_by(user_id=self.user.id).delete(synchronize_session=False)
        User.query.filter_by(id=self.user.id).delete(synchronize_session=False)
        db.session.commit()
        db.session.remove()
        self.ctx.pop()
        self.app.debug = False

    def login(self):
        r = self.client.post("/api/auth/login", json={"email": self.user.email, "password": self.password}, headers=APP_HEADER)
        self.assertEqual(r.status_code, 200, r.get_json())
        return r

    def test_login_sets_httponly_cookie(self):
        set_cookie = self.login().headers.get("Set-Cookie", "")
        self.assertIn("atmos_session=", set_cookie)
        self.assertIn("HttpOnly", set_cookie)
        self.assertIn("SameSite=Lax", set_cookie)
        self.assertIn("Path=/api", set_cookie)

    def test_cookie_is_secure_outside_debug(self):
        self.app.debug = False
        set_cookie = self.login().headers.get("Set-Cookie", "")
        self.assertIn("Secure", set_cookie)

    def test_cookie_authenticates(self):
        self.login()
        r = self.client.get("/api/auth/me")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.get_json()["user"]["email"], self.user.email)

    def test_changing_data_with_cookie_needs_app_header(self):
        self.login()
        self.assertEqual(self.client.patch("/api/auth/me", json={"name": "Outro"}).status_code, 403)
        r = self.client.patch("/api/auth/me", json={"name": "Outro"}, headers=APP_HEADER)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.get_json()["user"]["name"], "Outro")

    def test_logout_clears_cookie(self):
        self.login()
        r = self.client.post("/api/auth/logout", headers=APP_HEADER)
        self.assertEqual(r.status_code, 200)
        self.assertIn("atmos_session=;", r.headers.get("Set-Cookie", ""))
        self.assertEqual(self.client.get("/api/auth/me").status_code, 401)

    def test_old_header_token_moves_to_cookie(self):
        token = self.login().get_json()["token"]
        other = self.app.test_client()
        r = other.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
        self.assertEqual(r.status_code, 200)
        self.assertIn("atmos_session=", r.headers.get("Set-Cookie", ""))
        self.assertEqual(other.get("/api/auth/me").status_code, 200)

    def test_header_token_does_not_need_app_header(self):
        token = self.login().get_json()["token"]
        other = self.app.test_client()
        r = other.patch("/api/auth/me", json={"name": "Outro"}, headers={"Authorization": f"Bearer {token}"})
        self.assertEqual(r.status_code, 200)


if __name__ == "__main__":
    unittest.main()
