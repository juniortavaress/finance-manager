import datetime as dt
import uuid
from functools import wraps

import jwt
from flask import current_app, g

from app.core.errors import ApiError
from app.core.extensions import commit_if_dirty, db
from app.core.session_cookie import csrf_ok, read_token, remember_token
from app.models import AuthSession, User
from app.services.auth.admin_service import record_access
from app.services.auth.auth_service import decode_token, issue_token
from app.services.accounts.finance_service import sync_due_installments
from app.services.accounts.recurring_service import sync_recurring


# Parcelas que venceram e recorrentes automaticas que chegaram so' mudam quando
# o dia vira (criar ou editar ja gera o que for preciso na propria rota): basta
# checar no primeiro acesso de cada usuario no dia (por processo).
_last_sync_day_by_user = {}

# Sessao deslizante: quem usa o app nao precisa logar de novo. Quando o token tem mais
# que isto de idade, a sessao e' estendida e a resposta traz um token novo (header
# X-Refreshed-Token); quem fica sem usar pelo prazo todo precisa logar.
_REFRESH_AFTER = dt.timedelta(days=1)

# O ultimo acesso de cada dispositivo so e atualizado a cada alguns minutos.
_LAST_USED_INTERVAL = dt.timedelta(minutes=5)


def _sync_user_daily(user_id):
    today = dt.date.today()
    if _last_sync_day_by_user.get(user_id) == today:
        return
    _last_sync_day_by_user[user_id] = today
    sync_due_installments(user_id)
    sync_recurring(user_id)


def login_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        token, from_cookie = read_token()
        if not token:
            raise ApiError("Token de autenticação ausente", 401)
        if from_cookie and not csrf_ok():
            raise ApiError("Requisição recusada", 403)
        g.auth_from_header = not from_cookie
        g.current_token = token

        try:
            payload = decode_token(token)
        except jwt.ExpiredSignatureError:
            raise ApiError("Sessão expirada, faça login novamente", 401)
        except jwt.InvalidTokenError:
            raise ApiError("Token inválido", 401)

        user = db.session.get(User, payload["sub"])
        if user is None or user.deleted_at is not None:
            raise ApiError("Usuário não encontrado", 401)
        if user.blocked_at is not None:
            raise ApiError("Esta conta está bloqueada", 401)

        if user.tokens_valid_after is not None and payload.get("iat", 0) < int(user.tokens_valid_after.timestamp()):
            raise ApiError("Sessão encerrada, faça login novamente", 401)

        g.current_session_id = None
        sid = payload.get("sid")
        if sid:
            try:
                session = AuthSession.query.filter_by(id=uuid.UUID(sid), user_id=user.id).first()
            except ValueError:
                session = None
            now = dt.datetime.now(dt.timezone.utc)
            if session is None or session.expires_at < now:
                raise ApiError("Sessão encerrada, faça login novamente", 401)
            if session.last_used_at is None or now - session.last_used_at > _LAST_USED_INTERVAL:
                session.last_used_at = now
            g.current_session_id = session.id
            issued = dt.datetime.fromtimestamp(payload.get("iat", 0), dt.timezone.utc)
            if now - issued > _REFRESH_AFTER:
                minutes = current_app.config["JWT_EXPIRES_MINUTES"]
                session.expires_at = now + dt.timedelta(minutes=minutes)
                g.refreshed_token = remember_token(issue_token(user, session.id))

        g.current_user = user
        record_access(user)
        _sync_user_daily(user.id)
        commit_if_dirty()
        return fn(*args, **kwargs)

    return wrapper


def admin_required(fn):
    @wraps(fn)
    @login_required
    def wrapper(*args, **kwargs):
        if not g.current_user.is_admin:
            raise ApiError("Acesso restrito a administradores", 403)
        return fn(*args, **kwargs)

    return wrapper
