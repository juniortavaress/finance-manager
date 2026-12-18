"""Confirmacao de e-mail e "esqueci a senha": gera os links, manda os e-mails e confere os tokens.

- Confirmar conta: token assinado (JWT) que vale 48h e so funciona enquanto a senha
  for a mesma do cadastro (quem se cadastrar de novo com o e-mail invalida o link anterior).
- Redefinir senha: token aleatorio guardado so como hash em password_reset_tokens,
  vale 1h e uma vez so.
"""

import datetime as dt
import hashlib
import secrets

import jwt
from flask import current_app

from app.core.errors import ApiError
from app.core.extensions import db
from app.models import PasswordResetToken, User
from app.services.core.email_service import app_url, send_email

VERIFY_HOURS = 48
RESET_MINUTES = 60


def _now():
    return dt.datetime.now(dt.timezone.utc)


def _sha(value):
    return hashlib.sha256(value.encode()).hexdigest()


def safe_next(path):
    """So caminhos internos do app (evita mandar a pessoa para outro site depois de confirmar)."""
    if isinstance(path, str) and path.startswith("/") and not path.startswith("//") and len(path) < 300:
        return path
    return None


# ---- confirmar e-mail ----

def send_verification(user, name=None, next_path=None):
    payload = {
        "purpose": "verify",
        "sub": str(user.id),
        "ph": _sha(user.password_hash)[:16],
        "name": name or user.name,
        "exp": _now() + dt.timedelta(hours=VERIFY_HOURS),
    }
    token = jwt.encode(payload, current_app.config["JWT_SECRET"], algorithm="HS256")
    link = app_url("/confirmar-email", token=token, next=safe_next(next_path))
    send_email(
        user.email,
        "Confirme seu e-mail",
        f"Olá, {payload['name']}!",
        ["Falta só confirmar seu e-mail para começar a usar sua conta.", f"O link vale por {VERIFY_HOURS} horas."],
        "Confirmar e-mail",
        link,
    )


def send_already_registered(user):
    """Alguem tentou criar conta com um e-mail que ja tem conta: avisa o dono, sem revelar nada na tela."""
    send_email(
        user.email,
        "Você já tem uma conta",
        f"Olá, {user.name}!",
        [
            "Alguém tentou criar uma conta com este e-mail, mas você já tem uma.",
            "Se foi você e não lembra a senha, dá para criar uma nova. Se não foi, pode ignorar este e-mail.",
        ],
        "Redefinir senha",
        app_url("/esqueci-senha"),
    )


def read_verification(token):
    """Devolve (usuario, nome) do link de confirmacao, ou erro se o link nao vale mais."""
    invalid = ApiError("Este link de confirmação expirou ou não vale mais. Faça o cadastro de novo.", 400)
    try:
        payload = jwt.decode(token or "", current_app.config["JWT_SECRET"], algorithms=["HS256"])
    except jwt.InvalidTokenError:
        raise invalid
    if payload.get("purpose") != "verify":
        raise invalid
    user = db.session.get(User, payload.get("sub"))
    if user is None or user.deleted_at is not None or _sha(user.password_hash)[:16] != payload.get("ph"):
        raise invalid
    return user, (payload.get("name") or user.name).strip()


# ---- redefinir senha ----

def send_password_reset(user):
    now = _now()
    # Um link novo invalida os anteriores ainda nao usados.
    PasswordResetToken.query.filter_by(user_id=user.id, used_at=None).update({"used_at": now})
    token = secrets.token_urlsafe(32)
    db.session.add(
        PasswordResetToken(user_id=user.id, token_hash=_sha(token), expires_at=now + dt.timedelta(minutes=RESET_MINUTES))
    )
    db.session.commit()
    send_email(
        user.email,
        "Redefinir sua senha",
        f"Olá, {user.name}!",
        [
            "Recebemos um pedido para criar uma nova senha para sua conta.",
            f"O link vale por {RESET_MINUTES} minutos. Se não foi você, ignore este e-mail: sua senha continua a mesma.",
        ],
        "Criar nova senha",
        app_url("/redefinir-senha", token=token),
    )


def consume_password_reset(token):
    """Marca o link como usado e devolve o usuario dono dele."""
    row = PasswordResetToken.query.filter_by(token_hash=_sha(token or "")).first()
    if row is None or row.used_at is not None or row.expires_at < _now():
        raise ApiError("Este link expirou ou já foi usado. Peça um novo.", 400)
    user = db.session.get(User, row.user_id)
    if user is None or user.deleted_at is not None:
        raise ApiError("Este link expirou ou já foi usado. Peça um novo.", 400)
    row.used_at = _now()
    return user
