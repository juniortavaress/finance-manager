from sqlalchemy.dialects.postgresql import JSONB, UUID

from app.core.extensions import db
from app.models.base import BaseModel


PLACEHOLDER_DOMAIN = "@sem-conta.atmos"

# Papeis de acesso. "user_l1" e' o usuario comum; "admin" ve a area de administracao.
ROLE_ADMIN = "admin"
ROLE_USER_L1 = "user_l1"
ROLES = (ROLE_ADMIN, ROLE_USER_L1)


class User(BaseModel):
    __tablename__ = "users"

    name = db.Column(db.Text, nullable=False)
    email = db.Column(db.Text, nullable=False, unique=True, index=True)
    password_hash = db.Column(db.Text, nullable=False)
    avatar_url = db.Column(db.Text, nullable=True)
    currency_default = db.Column(db.Text, nullable=False, default="BRL")
    deleted_at = db.Column(db.DateTime(timezone=True), nullable=True)
    # Tokens emitidos antes deste instante deixam de valer (sair de todos os dispositivos).
    tokens_valid_after = db.Column(db.DateTime(timezone=True), nullable=True)
    role = db.Column(db.Text, nullable=False, default=ROLE_USER_L1, server_default=ROLE_USER_L1)
    # Conta bloqueada por um admin: nao entra e as sessoes abertas deixam de valer.
    blocked_at = db.Column(db.DateTime(timezone=True), nullable=True)
    blocked_reason = db.Column(db.Text, nullable=True)
    # Ultimo login (senha) e ultima vez que usou o app (atualizado a cada alguns minutos).
    last_login_at = db.Column(db.DateTime(timezone=True), nullable=True)
    last_seen_at = db.Column(db.DateTime(timezone=True), nullable=True)
    # Chave Pix de quem recebe: vai na mensagem de cobranca. So' o proprio usuario a ve em /auth.
    pix_key_type = db.Column(db.Text, nullable=True)
    pix_key = db.Column(db.Text, nullable=True)
    # Pessoa adicionada sem ter conta: entra em despesas e grupos como qualquer
    # amigo; quando alguem se cadastra com o mesmo e-mail e confirma o e-mail, o registro
    # vira a conta dessa pessoa e o historico vai junto. Nao consegue entrar (sem senha valida).
    is_placeholder = db.Column(db.Boolean, nullable=False, default=False, server_default="false")
    # Quando a pessoa clicou no link de confirmacao. Sem isso nao entra (nem assume uma conta "sem conta").
    email_verified_at = db.Column(db.DateTime(timezone=True), nullable=True)
    phone = db.Column(db.Text, nullable=True)
    # Link "adicionar por link": quem abrir vira amigo. Vale por 30 dias.
    friend_link_token = db.Column(db.Text, nullable=True, unique=True)
    friend_link_expires_at = db.Column(db.DateTime(timezone=True), nullable=True)

    def to_dict(self):
        return {
            "id": str(self.id),
            "name": self.name,
            "email": None if self.email.endswith(PLACEHOLDER_DOMAIN) else self.email,
            "is_placeholder": self.is_placeholder,
            "avatar_url": self.avatar_url,
            "currency_default": self.currency_default,
        }

    @property
    def is_admin(self):
        return self.role == ROLE_ADMIN

    def private_dict(self):
        return {**self.to_dict(), "role": self.role, "is_admin": self.is_admin, "pix_key_type": self.pix_key_type, "pix_key": self.pix_key}


class AuthSession(BaseModel):
    __tablename__ = "auth_sessions"

    user_id = db.Column(UUID(as_uuid=True), db.ForeignKey("users.id"), nullable=False, index=True)
    refresh_token_hash = db.Column(db.Text, nullable=True)
    user_agent = db.Column(db.Text, nullable=True)
    ip_address = db.Column(db.Text, nullable=True)
    expires_at = db.Column(db.DateTime(timezone=True), nullable=False)
    last_used_at = db.Column(db.DateTime(timezone=True), nullable=True)


class PasswordResetToken(BaseModel):
    """Link de "esqueci a senha": so o hash do token fica guardado (ver account_email_service)."""

    __tablename__ = "password_reset_tokens"

    user_id = db.Column(UUID(as_uuid=True), db.ForeignKey("users.id"), nullable=False, index=True)
    token_hash = db.Column(db.Text, nullable=False, index=True)
    expires_at = db.Column(db.DateTime(timezone=True), nullable=False)
    used_at = db.Column(db.DateTime(timezone=True), nullable=True)


class UserAccessDay(db.Model):
    """Um registro por usuario por dia em que ele usou o app: base dos graficos de acesso do admin."""

    __tablename__ = "user_access_days"

    user_id = db.Column(UUID(as_uuid=True), db.ForeignKey("users.id"), primary_key=True)
    day = db.Column(db.Date, primary_key=True, index=True)


class AdminAuditLog(BaseModel):
    """O que cada admin fez (bloquear, excluir, trocar papel, eventos societarios)."""

    __tablename__ = "admin_audit_log"

    actor_user_id = db.Column(UUID(as_uuid=True), db.ForeignKey("users.id"), nullable=False, index=True)
    target_user_id = db.Column(UUID(as_uuid=True), db.ForeignKey("users.id"), nullable=True, index=True)
    action = db.Column(db.Text, nullable=False)
    details = db.Column(JSONB, nullable=True)
