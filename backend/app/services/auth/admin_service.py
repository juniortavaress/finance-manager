"""Registro de acessos e de acoes dos admins, usados pela area de administracao."""

import datetime as dt

from sqlalchemy.dialects.postgresql import insert

from app.core.extensions import db
from app.models import AdminAuditLog, UserAccessDay

# Os dias do painel seguem o horario de Brasilia (sem horario de verao desde 2019).
BR_TZ = dt.timezone(dt.timedelta(hours=-3))

# O "visto por ultimo" so e' gravado a cada alguns minutos, para nao escrever a cada chamada.
_SEEN_INTERVAL = dt.timedelta(minutes=5)

# Dia do ultimo acesso ja gravado de cada usuario (por processo).
_access_day_by_user = {}


def today_br():
    return dt.datetime.now(BR_TZ).date()


def record_access(user):
    """Marca que o usuario usou o app agora: ultimo acesso e o dia nos graficos.

    Nao faz commit; quem chama (login_required) grava junto com o resto.
    """
    now = dt.datetime.now(dt.timezone.utc)
    if user.last_seen_at is None or now - user.last_seen_at > _SEEN_INTERVAL:
        user.last_seen_at = now

    day = now.astimezone(BR_TZ).date()
    if _access_day_by_user.get(user.id) == day:
        return
    db.session.execute(
        insert(UserAccessDay).values(user_id=user.id, day=day).on_conflict_do_nothing()
    )
    _access_day_by_user[user.id] = day


def log_action(actor, action, target=None, **details):
    """Guarda uma acao de admin no registro. Nao faz commit."""
    db.session.add(
        AdminAuditLog(
            actor_user_id=actor.id,
            target_user_id=target.id if target is not None else None,
            action=action,
            details=details or None,
        )
    )

