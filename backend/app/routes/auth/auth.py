import datetime as dt
import uuid

from flask import Blueprint, abort, g, request, send_file

from app.core.auth_decorator import login_required
from app.core.errors import ApiError
from app.core.extensions import db
from app.models import AuthSession, User
from app.models.user import PLACEHOLDER_DOMAIN
from app.services.auth.account_email_service import (
    consume_password_reset,
    read_verification,
    send_already_registered,
    send_password_reset,
    send_verification,
)
from app.core.rate_limit import client_ip, hit, reset
from app.core.session_cookie import forget_session, remember_token
from app.core.validation import clean_currency
from app.services.auth.avatar_service import MAX_BYTES as AVATAR_MAX_BYTES, delete_avatar, local_file, upload_avatar
from app.services.auth.auth_service import describe_device, hash_password, issue_token, start_session, verify_password

auth_bp = Blueprint("auth", __name__)

MIN_PASSWORD_LENGTH = 8
MAX_PASSWORD_BYTES = 72
LOGIN_MAX_ATTEMPTS = 8
REGISTER_MAX_ATTEMPTS = 10
LOGIN_IP_MAX_ATTEMPTS = 40
RATE_WINDOW_SECONDS = 900


@auth_bp.post("/register")
def register():
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""

    hit(f"register:{client_ip()}", REGISTER_MAX_ATTEMPTS, RATE_WINDOW_SECONDS)

    if not name:
        raise ApiError("Informe seu nome", 400)
    if not email or "@" not in email or email.endswith(PLACEHOLDER_DOMAIN):
        raise ApiError("Informe um email válido", 400)
    _check_new_password(password)
    hit(f"register-email:{email}", 5, 3600)

    # A resposta e a mesma em todos os casos ("confira seu e-mail"): a tela de cadastro
    # nao revela quem ja tem conta. So quem abre o e-mail consegue entrar.
    existing = User.query.filter_by(email=email).first()
    if existing is not None and existing.email_verified_at is not None:
        send_already_registered(existing)
        return {"verification_sent": True}, 202

    if existing is not None:
        # Conta ainda nao confirmada, ou alguem ja tinha adicionado esta pessoa sem conta:
        # guarda a senha nova e so libera depois do clique no e-mail. Ai o registro vira
        # a conta dela, com amizades, grupos e saldos ja vinculados.
        user = existing
        user.password_hash = hash_password(password)
    else:
        user = User(name=name, email=email, password_hash=hash_password(password))
        db.session.add(user)
    db.session.commit()
    send_verification(user, name=name, next_path=data.get("next"))
    return {"verification_sent": True}, 202


def _check_new_password(password):
    if len(password) < MIN_PASSWORD_LENGTH:
        raise ApiError(f"A senha deve ter pelo menos {MIN_PASSWORD_LENGTH} caracteres", 400)
    if len(password.encode("utf-8")) > MAX_PASSWORD_BYTES:
        raise ApiError("A senha é muito longa", 400)


@auth_bp.post("/verify-email")
def verify_email():
    """Clique no link do e-mail: confirma a conta e ja entra."""
    data = request.get_json(silent=True) or {}
    hit(f"verify:{client_ip()}", 30, RATE_WINDOW_SECONDS)
    user, name = read_verification(data.get("token"))
    if user.email_verified_at is None:
        user.email_verified_at = dt.datetime.now(dt.timezone.utc)
        user.is_placeholder = False
        if name:
            user.name = name
    user.last_login_at = dt.datetime.now(dt.timezone.utc)
    db.session.commit()
    token = start_session(user, request)
    return {"token": token, "user": user.private_dict()}


@auth_bp.post("/resend-verification")
def resend_verification():
    data = request.get_json(silent=True) or {}
    email = (data.get("email") or "").strip().lower()
    hit(f"resend:{client_ip()}", 10, RATE_WINDOW_SECONDS)
    hit(f"resend-email:{email}", 3, RATE_WINDOW_SECONDS)
    user = User.query.filter_by(email=email).first() if email else None
    if user is not None and user.email_verified_at is None and not user.is_placeholder and user.deleted_at is None:
        send_verification(user, next_path=data.get("next"))
    return {"ok": True}


@auth_bp.post("/forgot-password")
def forgot_password():
    """Manda o link para criar uma senha nova. Responde igual exista ou nao a conta."""
    data = request.get_json(silent=True) or {}
    email = (data.get("email") or "").strip().lower()
    hit(f"forgot:{client_ip()}", 10, RATE_WINDOW_SECONDS)
    hit(f"forgot-email:{email}", 3, RATE_WINDOW_SECONDS)
    user = User.query.filter_by(email=email).first() if email else None
    if user is not None and user.deleted_at is None and not email.endswith(PLACEHOLDER_DOMAIN):
        send_password_reset(user)
    return {"ok": True}


@auth_bp.post("/reset-password")
def reset_password():
    """Senha nova pelo link do e-mail: derruba as sessoes antigas e ja entra."""
    data = request.get_json(silent=True) or {}
    password = data.get("password") or ""
    hit(f"reset:{client_ip()}", 20, RATE_WINDOW_SECONDS)
    _check_new_password(password)
    user = consume_password_reset(data.get("token"))
    now = dt.datetime.now(dt.timezone.utc)
    user.password_hash = hash_password(password)
    user.tokens_valid_after = now
    AuthSession.query.filter_by(user_id=user.id).delete()
    # Abrir o link prova que o e-mail e da pessoa.
    if user.email_verified_at is None:
        user.email_verified_at = now
        user.is_placeholder = False
    db.session.commit()
    token = start_session(user, request)
    return {"token": token, "user": user.private_dict()}


@auth_bp.post("/login")
def login():
    data = request.get_json(silent=True) or {}
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""

    if not email or not password:
        raise ApiError("Informe email e senha", 400)

    # Por IP + email: errar a senha de outra pessoa nao trava o login dela de outro lugar.
    # O teto por IP segura quem tenta muitos emails da mesma maquina.
    ip = client_ip()
    rate_key = f"login:{ip}:{email}"
    hit(rate_key, LOGIN_MAX_ATTEMPTS, RATE_WINDOW_SECONDS)
    hit(f"login-ip:{ip}", LOGIN_IP_MAX_ATTEMPTS, RATE_WINDOW_SECONDS)

    user = User.query.filter_by(email=email).first()
    if user is None or user.deleted_at is not None or not verify_password(password, user.password_hash):
        raise ApiError("Email ou senha inválidos", 401)
    # Cadastro (ou conta "sem conta" assumida) ainda nao confirmado pelo e-mail.
    if user.is_placeholder or user.email_verified_at is None:
        raise ApiError("Confirme seu e-mail para entrar: o link está na sua caixa de entrada.", 403, {"code": "email_not_verified"})
    if user.blocked_at is not None:
        raise ApiError("Esta conta está bloqueada. Fale com o administrador.", 403)
    reset(rate_key)
    user.last_login_at = dt.datetime.now(dt.timezone.utc)
    token = start_session(user, request)
    return {"token": token, "user": user.private_dict()}


@auth_bp.get("/me")
@login_required
def me():
    data = {"user": g.current_user.private_dict()}
    if g.current_session_id is None:
        # Login feito antes da lista de dispositivos existir: registra este
        # aparelho agora e entrega um token ligado a ele.
        data["token"] = start_session(g.current_user, request)
    elif g.auth_from_header:
        # App que ainda guarda o token no navegador (versao antiga): passa a sessao
        # para o cookie, sem pedir login de novo.
        remember_token(g.current_token)
    return data


@auth_bp.patch("/me")
@login_required
def update_me():
    data = request.get_json(silent=True) or {}
    user = g.current_user

    if "name" in data:
        name = (data["name"] or "").strip()
        if not name:
            raise ApiError("Informe seu nome", 400)
        user.name = name
    if "currency_default" in data:
        user.currency_default = clean_currency(data["currency_default"])

    if "pix_key" in data:
        key = (data["pix_key"] or "").strip()
        if len(key) > 120:
            raise ApiError("Chave Pix muito longa", 400)
        user.pix_key = key or None
        user.pix_key_type = (data.get("pix_key_type") or "").strip() or None if key else None

    db.session.commit()
    return {"user": user.private_dict()}


@auth_bp.put("/me/avatar")
@login_required
def upload_my_avatar():
    """Troca a foto de perfil: o corpo e' a imagem crua (o app ja manda cortada e reduzida)."""
    user = g.current_user
    if (request.content_length or 0) > AVATAR_MAX_BYTES:
        raise ApiError("A foto deve ter no máximo 1 MB", 400)
    data = request.get_data(cache=False)
    old_url = user.avatar_url
    user.avatar_url = upload_avatar(user.id, data)
    db.session.commit()
    delete_avatar(user.id, old_url)
    return {"user": user.private_dict()}


@auth_bp.get("/avatars/<user_id>/<name>")
def local_avatar(user_id, name):
    """Foto de perfil guardada no disco (so' existe no ambiente local, sem Supabase)."""
    path = local_file(user_id, name)
    if not path:
        abort(404)
    return send_file(path, max_age=31536000)


@auth_bp.delete("/me/avatar")
@login_required
def remove_my_avatar():
    user = g.current_user
    old_url = user.avatar_url
    user.avatar_url = None
    db.session.commit()
    delete_avatar(user.id, old_url)
    return {"user": user.private_dict()}


@auth_bp.patch("/password")
@login_required
def change_password():
    data = request.get_json(silent=True) or {}
    user = g.current_user
    current = data.get("current_password") or ""
    new = data.get("new_password") or ""

    hit(f"password:{user.id}", LOGIN_MAX_ATTEMPTS, RATE_WINDOW_SECONDS)

    if not verify_password(current, user.password_hash):
        raise ApiError("Senha atual incorreta", 400)
    if len(new) < MIN_PASSWORD_LENGTH:
        raise ApiError(f"A nova senha deve ter pelo menos {MIN_PASSWORD_LENGTH} caracteres", 400)
    if len(new.encode("utf-8")) > MAX_PASSWORD_BYTES:
        raise ApiError("A nova senha é muito longa", 400)
    if new == current:
        raise ApiError("A nova senha deve ser diferente da atual", 400)

    user.password_hash = hash_password(new)
    # Trocar a senha derruba as outras sessoes; a atual segue com um token novo.
    token = _revoke_other_sessions(user)
    reset(f"password:{user.id}")
    return {"ok": True, "token": token}


def _revoke_other_sessions(user):
    """Encerra todos os outros dispositivos e devolve um token novo para o atual."""
    # tokens_valid_after cobre tokens antigos, emitidos antes de existir a lista de sessoes.
    user.tokens_valid_after = dt.datetime.now(dt.timezone.utc)
    current_id = g.current_session_id
    others = AuthSession.query.filter(AuthSession.user_id == user.id)
    if current_id:
        others = others.filter(AuthSession.id != current_id)
    others.delete(synchronize_session=False)
    db.session.commit()
    if current_id:
        return remember_token(issue_token(user, current_id))
    return start_session(user, request)


@auth_bp.post("/logout-all")
@login_required
def logout_all():
    return {"ok": True, "token": _revoke_other_sessions(g.current_user)}


@auth_bp.post("/logout")
@login_required
def logout():
    if g.current_session_id:
        AuthSession.query.filter_by(id=g.current_session_id, user_id=g.current_user.id).delete()
        db.session.commit()
    forget_session()
    return {"ok": True}


@auth_bp.get("/sessions")
@login_required
def list_sessions():
    now = dt.datetime.now(dt.timezone.utc)
    sessions = (
        AuthSession.query.filter(AuthSession.user_id == g.current_user.id, AuthSession.expires_at >= now)
        .order_by(AuthSession.last_used_at.desc().nullslast(), AuthSession.created_at.desc())
        .all()
    )
    return {
        "sessions": [
            {
                "id": str(s.id),
                "device": describe_device(s.user_agent),
                "ip_address": s.ip_address,
                "created_at": s.created_at.isoformat(),
                "last_used_at": (s.last_used_at or s.created_at).isoformat(),
                "current": s.id == g.current_session_id,
            }
            for s in sessions
        ]
    }


@auth_bp.delete("/sessions/<session_id>")
@login_required
def revoke_session(session_id):
    try:
        sid = uuid.UUID(session_id)
    except ValueError:
        raise ApiError("Sessão não encontrada", 404)
    if sid == g.current_session_id:
        raise ApiError("Para sair deste dispositivo, use o botão Sair do menu", 400)
    deleted = AuthSession.query.filter_by(id=sid, user_id=g.current_user.id).delete()
    db.session.commit()
    if not deleted:
        raise ApiError("Sessão não encontrada", 404)
    return {"ok": True}


@auth_bp.delete("/me")
@login_required
def delete_me():
    """Encerra a conta (exclusao logica). O email e' liberado para um novo cadastro."""
    data = request.get_json(silent=True) or {}
    user = g.current_user

    hit(f"delete-account:{user.id}", LOGIN_MAX_ATTEMPTS, RATE_WINDOW_SECONDS)
    if not verify_password(data.get("password") or "", user.password_hash):
        raise ApiError("Senha incorreta", 400)

    user.deleted_at = dt.datetime.now(dt.timezone.utc)
    AuthSession.query.filter_by(user_id=user.id).delete()
    user.email = f"excluido-{user.id}@atmos.invalid"
    db.session.commit()
    forget_session()
    return {"ok": True}

