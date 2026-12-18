"""Area de administracao: painel de uso, usuarios (papel, bloqueio, exclusao) e registro de acoes."""

import datetime as dt
from collections import Counter

from flask import Blueprint, g, request
from sqlalchemy import func, or_

from app.core.auth_decorator import admin_required
from app.core.errors import ApiError
from app.core.extensions import db
from app.models import (
    Account,
    AdminAuditLog,
    AuthSession,
    Friendship,
    GroupMember,
    Transaction,
    User,
    UserAccessDay,
)
from app.models.user import ROLE_ADMIN, ROLES
from app.services.auth.admin_service import BR_TZ, log_action, today_br
from app.services.auth.auth_service import describe_device

admin_bp = Blueprint("admin", __name__)

PERIODS = (7, 30, 90, 365)
# Sem acesso ha mais que isto, o usuario conta como inativo.
INACTIVE_AFTER = dt.timedelta(days=30)
MAX_PAGE_SIZE = 100


def _people():
    """Contas de verdade: sem os contatos sem conta e sem as excluidas."""
    return User.query.filter(User.deleted_at.is_(None), User.is_placeholder.is_(False))


def _iso(value):
    return value.isoformat() if value is not None else None


def _status(user):
    if user.blocked_at is not None:
        return "blocked"
    now = dt.datetime.now(dt.timezone.utc)
    if user.last_seen_at is None or now - user.last_seen_at > INACTIVE_AFTER:
        return "inactive"
    return "active"


def _user_row(user, sessions=0, access_days=0):
    return {
        "id": str(user.id),
        "name": user.name,
        "email": user.email,
        "avatar_url": user.avatar_url,
        "role": user.role,
        "status": _status(user),
        "created_at": _iso(user.created_at),
        "last_seen_at": _iso(user.last_seen_at),
        "last_login_at": _iso(user.last_login_at),
        "blocked_at": _iso(user.blocked_at),
        "blocked_reason": user.blocked_reason,
        "active_sessions": sessions,
        "access_days_30": access_days,
        "is_me": user.id == g.current_user.id,
    }


def _get_target(user_id):
    user = db.session.get(User, user_id)
    if user is None or user.deleted_at is not None or user.is_placeholder:
        raise ApiError("Usuário não encontrado", 404)
    return user


def _not_self(user, message):
    if user.id == g.current_user.id:
        raise ApiError(message, 400)


def _count_by_day(query_rows):
    return {day: count for day, count in query_rows}


def _local_day(column):
    """Data em horario de Brasilia de uma coluna timestamptz."""
    return func.date(func.timezone("America/Sao_Paulo", column))


@admin_bp.get("/overview")
@admin_required
def overview():
    try:
        days = int(request.args.get("days", 30))
    except ValueError:
        days = 30
    if days not in PERIODS:
        days = 30

    today = today_br()
    start = today - dt.timedelta(days=days - 1)
    prev_start = start - dt.timedelta(days=days)
    start_ts = dt.datetime.combine(start, dt.time(), BR_TZ)
    prev_start_ts = dt.datetime.combine(prev_start, dt.time(), BR_TZ)
    now = dt.datetime.now(dt.timezone.utc)

    people = _people()
    people_ids = people.with_entities(User.id).subquery()

    def active_between(first_day, last_day):
        return (
            db.session.query(func.count(func.distinct(UserAccessDay.user_id)))
            .filter(UserAccessDay.day >= first_day, UserAccessDay.day <= last_day)
            .filter(UserAccessDay.user_id.in_(db.select(people_ids)))
            .scalar()
        )

    total = people.count()
    signups = people.filter(User.created_at >= start_ts).count()
    signups_prev = people.filter(User.created_at >= prev_start_ts, User.created_at < start_ts).count()
    active = active_between(start, today)
    active_prev = active_between(prev_start, start - dt.timedelta(days=1))
    transactions = Transaction.query.filter(Transaction.created_at >= start_ts).count()
    transactions_prev = Transaction.query.filter(
        Transaction.created_at >= prev_start_ts, Transaction.created_at < start_ts
    ).count()

    totals = {
        "users": total,
        "admins": people.filter(User.role == ROLE_ADMIN).count(),
        "blocked": people.filter(User.blocked_at.isnot(None)).count(),
        "inactive": people.filter(
            User.blocked_at.is_(None), or_(User.last_seen_at.is_(None), User.last_seen_at < now - INACTIVE_AFTER)
        ).count(),
        "contacts_without_account": User.query.filter(User.deleted_at.is_(None), User.is_placeholder.is_(True)).count(),
        "active_today": active_between(today, today),
        "active_7d": active_between(today - dt.timedelta(days=6), today),
        "active_30d": active_between(today - dt.timedelta(days=29), today),
        "active": active,
        "active_prev": active_prev,
        "signups": signups,
        "signups_prev": signups_prev,
        "transactions": transactions,
        "transactions_prev": transactions_prev,
        "deleted": User.query.filter(User.deleted_at >= start_ts).count(),
    }

    # Serie do grafico: por dia ate 90 dias, por mes no ano.
    active_by_day = _count_by_day(
        db.session.query(UserAccessDay.day, func.count(UserAccessDay.user_id))
        .filter(UserAccessDay.day >= start, UserAccessDay.user_id.in_(db.select(people_ids)))
        .group_by(UserAccessDay.day)
        .all()
    )
    signup_day = _local_day(User.created_at)
    signups_by_day = _count_by_day(
        people.filter(User.created_at >= start_ts).with_entities(signup_day, func.count(User.id)).group_by(signup_day).all()
    )

    series = []
    if days <= 90:
        for i in range(days):
            day = start + dt.timedelta(days=i)
            series.append({"key": day.isoformat(), "active": active_by_day.get(day, 0), "signups": signups_by_day.get(day, 0)})
    else:
        # No ano, "ativos" do mes = pessoas diferentes que acessaram no mes.
        month = func.date_trunc("month", UserAccessDay.day)
        active_by_month = {
            m.date().isoformat()[:7]: c
            for m, c in db.session.query(month, func.count(func.distinct(UserAccessDay.user_id)))
            .filter(UserAccessDay.day >= start, UserAccessDay.user_id.in_(db.select(people_ids)))
            .group_by(month)
            .all()
        }
        signups_by_month = Counter()
        for day, count in signups_by_day.items():
            signups_by_month[day.isoformat()[:7]] += count
        cursor = dt.date(start.year, start.month, 1)
        while cursor <= today:
            key = cursor.isoformat()[:7]
            series.append({"key": key, "active": active_by_month.get(key, 0), "signups": signups_by_month.get(key, 0)})
            cursor = dt.date(cursor.year + (cursor.month == 12), cursor.month % 12 + 1, 1)

    # Aparelhos usados no periodo (sessoes ativas no periodo, por navegador/sistema).
    devices = Counter()
    for (user_agent,) in (
        db.session.query(AuthSession.user_agent)
        .filter(func.coalesce(AuthSession.last_used_at, AuthSession.created_at) >= start_ts)
        .filter(AuthSession.user_id.in_(db.select(people_ids)))
        .all()
    ):
        devices[describe_device(user_agent)] += 1

    # Quem mais usou no periodo (dias com acesso).
    top_rows = (
        db.session.query(User, func.count(UserAccessDay.day).label("days"))
        .join(UserAccessDay, UserAccessDay.user_id == User.id)
        .filter(UserAccessDay.day >= start, User.deleted_at.is_(None), User.is_placeholder.is_(False))
        .group_by(User.id)
        .order_by(func.count(UserAccessDay.day).desc(), User.name)
        .limit(5)
        .all()
    )

    recent = people.order_by(User.created_at.desc()).limit(5).all()

    return {
        "days": days,
        "granularity": "day" if days <= 90 else "month",
        "totals": totals,
        "series": series,
        "devices": [{"label": label, "count": count} for label, count in devices.most_common(6)],
        "most_active": [
            {"id": str(u.id), "name": u.name, "email": u.email, "avatar_url": u.avatar_url, "days": d}
            for u, d in top_rows
        ],
        "recent_signups": [
            {"id": str(u.id), "name": u.name, "email": u.email, "avatar_url": u.avatar_url, "created_at": _iso(u.created_at)}
            for u in recent
        ],
    }


@admin_bp.get("/users")
@admin_required
def list_users():
    q = (request.args.get("q") or "").strip()
    status = request.args.get("status") or "all"
    sort = request.args.get("sort") or "last_seen"
    try:
        page = max(int(request.args.get("page", 1)), 1)
        page_size = min(max(int(request.args.get("page_size", 50)), 1), MAX_PAGE_SIZE)
    except ValueError:
        raise ApiError("Página inválida", 400)

    now = dt.datetime.now(dt.timezone.utc)
    inactive_cut = now - INACTIVE_AFTER
    base = _people()
    if q:
        like = f"%{q.lower()}%"
        base = base.filter(or_(func.lower(User.name).like(like), func.lower(User.email).like(like)))

    filters = {
        "all": None,
        "active": [User.blocked_at.is_(None), User.last_seen_at >= inactive_cut],
        "inactive": [User.blocked_at.is_(None), or_(User.last_seen_at.is_(None), User.last_seen_at < inactive_cut)],
        "blocked": [User.blocked_at.isnot(None)],
        "admin": [User.role == ROLE_ADMIN],
    }
    if status not in filters:
        status = "all"
    counts = {key: (base.filter(*cond) if cond else base).count() for key, cond in filters.items()}

    query = base.filter(*filters[status]) if filters[status] else base
    order = {
        "name": [func.lower(User.name)],
        "created": [User.created_at.desc()],
        "last_seen": [User.last_seen_at.desc().nullslast(), func.lower(User.name)],
    }.get(sort, [User.last_seen_at.desc().nullslast()])
    total = query.count()
    users = query.order_by(*order).offset((page - 1) * page_size).limit(page_size).all()

    ids = [u.id for u in users]
    sessions = dict(
        db.session.query(AuthSession.user_id, func.count(AuthSession.id))
        .filter(AuthSession.user_id.in_(ids), AuthSession.expires_at >= now)
        .group_by(AuthSession.user_id)
        .all()
    ) if ids else {}
    since = today_br() - dt.timedelta(days=29)
    access = dict(
        db.session.query(UserAccessDay.user_id, func.count(UserAccessDay.day))
        .filter(UserAccessDay.user_id.in_(ids), UserAccessDay.day >= since)
        .group_by(UserAccessDay.user_id)
        .all()
    ) if ids else {}

    return {
        "users": [_user_row(u, sessions.get(u.id, 0), access.get(u.id, 0)) for u in users],
        "total": total,
        "page": page,
        "page_size": page_size,
        "counts": counts,
    }


@admin_bp.get("/users/<uuid:user_id>")
@admin_required
def get_user(user_id):
    user = _get_target(user_id)
    now = dt.datetime.now(dt.timezone.utc)
    sessions = (
        AuthSession.query.filter(AuthSession.user_id == user.id, AuthSession.expires_at >= now)
        .order_by(AuthSession.last_used_at.desc().nullslast(), AuthSession.created_at.desc())
        .all()
    )
    today = today_br()
    since = today - dt.timedelta(days=89)
    days = {
        d
        for (d,) in db.session.query(UserAccessDay.day)
        .filter(UserAccessDay.user_id == user.id, UserAccessDay.day >= since)
        .all()
    }
    access_30 = sum(1 for d in days if d >= today - dt.timedelta(days=29))

    friends = Friendship.query.filter(
        Friendship.status == "accepted",
        or_(Friendship.requester_id == user.id, Friendship.addressee_id == user.id),
    ).count()

    logs = (
        AdminAuditLog.query.filter(AdminAuditLog.target_user_id == user.id)
        .order_by(AdminAuditLog.created_at.desc())
        .limit(10)
        .all()
    )

    return {
        "user": _user_row(user, len(sessions), access_30),
        "activity": [
            {"day": (since + dt.timedelta(days=i)).isoformat(), "active": (since + dt.timedelta(days=i)) in days}
            for i in range(90)
        ],
        "stats": {
            "transactions": Transaction.query.filter_by(user_id=user.id).count(),
            "accounts": Account.query.filter_by(user_id=user.id, archived=False).count(),
            "friends": friends,
            "groups": GroupMember.query.filter_by(user_id=user.id).count(),
            "access_days_90": len(days),
        },
        "sessions": [
            {
                "id": str(s.id),
                "device": describe_device(s.user_agent),
                "ip_address": s.ip_address,
                "created_at": _iso(s.created_at),
                "last_used_at": _iso(s.last_used_at or s.created_at),
            }
            for s in sessions
        ],
        "log": [_log_dict(entry, {}) for entry in logs],
    }


@admin_bp.patch("/users/<uuid:user_id>")
@admin_required
def update_user(user_id):
    user = _get_target(user_id)
    data = request.get_json(silent=True) or {}
    role = data.get("role")
    if role not in ROLES:
        raise ApiError("Papel inválido", 400)
    _not_self(user, "Você não pode mudar o seu próprio papel")
    if role != user.role:
        log_action(g.current_user, "user.role", user, before=user.role, after=role)
        user.role = role
        db.session.commit()
    return {"user": _user_row(user)}


@admin_bp.post("/users/<uuid:user_id>/block")
@admin_required
def block_user(user_id):
    user = _get_target(user_id)
    _not_self(user, "Você não pode bloquear a sua própria conta")
    data = request.get_json(silent=True) or {}
    reason = (data.get("reason") or "").strip()[:300] or None
    user.blocked_at = dt.datetime.now(dt.timezone.utc)
    user.blocked_reason = reason
    # Os aparelhos logados saem na hora.
    AuthSession.query.filter_by(user_id=user.id).delete()
    log_action(g.current_user, "user.block", user, reason=reason)
    db.session.commit()
    return {"user": _user_row(user)}


@admin_bp.post("/users/<uuid:user_id>/unblock")
@admin_required
def unblock_user(user_id):
    user = _get_target(user_id)
    if user.blocked_at is not None:
        user.blocked_at = None
        user.blocked_reason = None
        log_action(g.current_user, "user.unblock", user)
        db.session.commit()
    return {"user": _user_row(user)}


@admin_bp.post("/users/<uuid:user_id>/logout-all")
@admin_required
def logout_user(user_id):
    user = _get_target(user_id)
    _not_self(user, "Para sair dos seus aparelhos, use Configurações > Segurança")
    user.tokens_valid_after = dt.datetime.now(dt.timezone.utc)
    count = AuthSession.query.filter_by(user_id=user.id).delete()
    log_action(g.current_user, "user.logout_all", user, sessions=count)
    db.session.commit()
    return {"ok": True, "sessions": count}


@admin_bp.delete("/users/<uuid:user_id>")
@admin_required
def delete_user(user_id):
    """Exclui a conta do mesmo jeito que o proprio usuario faria (exclusao logica)."""
    user = _get_target(user_id)
    _not_self(user, "Você não pode excluir a sua própria conta por aqui")
    log_action(g.current_user, "user.delete", user, name=user.name, email=user.email)
    user.deleted_at = dt.datetime.now(dt.timezone.utc)
    AuthSession.query.filter_by(user_id=user.id).delete()
    user.email = f"excluido-{user.id}@atmos.invalid"
    db.session.commit()
    return {"ok": True}


def _log_dict(entry, names):
    def person(user_id):
        if user_id is None:
            return None
        if user_id not in names:
            u = db.session.get(User, user_id)
            names[user_id] = {"id": str(user_id), "name": u.name if u else "—", "avatar_url": u.avatar_url if u else None}
        return names[user_id]

    return {
        "id": str(entry.id),
        "action": entry.action,
        "details": entry.details or {},
        "created_at": _iso(entry.created_at),
        "actor": person(entry.actor_user_id),
        "target": person(entry.target_user_id),
    }


@admin_bp.get("/audit-log")
@admin_required
def audit_log():
    action = request.args.get("action") or ""
    try:
        page = max(int(request.args.get("page", 1)), 1)
        page_size = min(max(int(request.args.get("page_size", 50)), 1), MAX_PAGE_SIZE)
    except ValueError:
        raise ApiError("Página inválida", 400)
    query = AdminAuditLog.query
    if action:
        query = query.filter(AdminAuditLog.action.like(f"{action}%"))
    total = query.count()
    entries = query.order_by(AdminAuditLog.created_at.desc()).offset((page - 1) * page_size).limit(page_size).all()
    names = {}
    return {"entries": [_log_dict(e, names) for e in entries], "total": total, "page": page, "page_size": page_size}

