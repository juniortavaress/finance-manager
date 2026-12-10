import datetime as dt
import secrets

from flask import Blueprint, g, request
from sqlalchemy.orm import selectinload

from app.auth_decorator import login_required
from app.errors import ApiError
from app.extensions import db
from app.models import Group, GroupMember, SharedExpense, Settlement, User
from app.routes.friends import are_friends
from app.services.split_service import (
    compute_group_debt_pairs,
    compute_group_net_balances,
    load_group_activity,
    net_balances_from,
    simplify_group_debts,
)

groups_bp = Blueprint("groups", __name__)


def _get_member(group_id, user_id):
    return GroupMember.query.filter_by(group_id=group_id, user_id=user_id).first()


def _require_membership(group_id):
    membership = _get_member(group_id, g.current_user.id)
    if membership is None:
        raise ApiError("Grupo não encontrado", 404)
    return membership


GROUP_KINDS = {"viagem", "casa", "casal", "evento", "outro"}
GROUP_CURRENCIES = {"BRL", "USD", "EUR", "GBP", "ARS", "CLP", "UYU", "PYG", "CAD", "AUD", "JPY", "CHF"}


def _parse_group_settings(data):
    """Moeda, tipo e periodo do grupo; so' devolve as chaves que vieram no corpo."""
    out = {}
    if "currency" in data:
        currency = (data["currency"] or "BRL").strip().upper()
        if currency not in GROUP_CURRENCIES:
            raise ApiError("Moeda não suportada", 400)
        out["currency"] = currency
    if "kind" in data:
        kind = (data["kind"] or "").strip().lower() or None
        if kind is not None and kind not in GROUP_KINDS:
            raise ApiError("Tipo de grupo inválido", 400)
        out["kind"] = kind
    for key in ("period_start", "period_end"):
        if key in data:
            raw = data[key]
            try:
                out[key] = dt.date.fromisoformat(raw) if raw else None
            except (TypeError, ValueError):
                raise ApiError("Data do período inválida", 400)
    start, end = out.get("period_start"), out.get("period_end")
    if start and end and end < start:
        raise ApiError("O fim do período não pode ser antes do início", 400)
    return out


@groups_bp.get("/")
@login_required
def list_groups():
    """Grupos do usuario, ativos e arquivados (a tela filtra pela flag `archived`)."""
    memberships = (
        GroupMember.query.filter_by(user_id=g.current_user.id)
        .options(selectinload(GroupMember.group).selectinload(Group.members).selectinload(GroupMember.user))
        .all()
    )
    expenses_by_group, settlements_by_group = load_group_activity([m.group_id for m in memberships])
    result = []
    for m in memberships:
        group = m.group
        expenses = expenses_by_group[group.id]
        net = net_balances_from(expenses, settlements_by_group[group.id])
        data = group.to_dict()
        data["member_count"] = len(group.members)
        data["members"] = [
            {"user_id": str(gm.user_id), "name": gm.user.name if gm.user else ""} for gm in group.members
        ]
        data["my_balance"] = float(net.get(g.current_user.id, 0))
        data["total_spent"] = float(sum((e.total_amount for e in expenses), 0))
        data["expense_count"] = len(expenses)
        result.append(data)
    return {"groups": result}


@groups_bp.post("/")
@login_required
def create_group():
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    member_ids = data.get("member_ids") or []
    icon = data.get("icon") or "\U0001F465"
    color_hex = data.get("color_hex") or "#0F5C5C"
    settings = _parse_group_settings(data)

    if not name:
        raise ApiError("Nome do grupo é obrigatório", 400)

    for member_id in member_ids:
        if not are_friends(g.current_user.id, member_id):
            raise ApiError("Só é possível adicionar amigos aceitos ao grupo", 400)

    group = Group(name=name, created_by=g.current_user.id, icon=icon, color_hex=color_hex, **settings)
    # O link de convite sempre existe e vale; so' muda se a pessoa gerar outro.
    group.invite_enabled = True
    group.invite_token = secrets.token_urlsafe(9)
    if "simplify_debts" in data:
        group.simplify_debts = bool(data["simplify_debts"])
    db.session.add(group)
    db.session.flush()

    db.session.add(GroupMember(group_id=group.id, user_id=g.current_user.id))
    for member_id in set(member_ids):
        if str(member_id) == str(g.current_user.id):
            continue
        db.session.add(GroupMember(group_id=group.id, user_id=member_id))

    db.session.commit()
    return {"group": group.to_dict()}, 201


@groups_bp.get("/<uuid:group_id>")
@login_required
def get_group(group_id):
    _require_membership(group_id)
    group = db.session.get(Group, group_id)
    if group is None:
        raise ApiError("Grupo não encontrado", 404)

    net = compute_group_net_balances(group.id)
    members = [{**m.to_dict(), "balance": float(net.get(m.user_id, 0))} for m in group.members]

    expenses = (
        SharedExpense.query.filter_by(group_id=group.id)
        .order_by(SharedExpense.created_at.desc())
        .all()
    )
    settlements = (
        Settlement.query.filter_by(group_id=group.id).order_by(Settlement.created_at.desc()).all()
    )

    data = group.to_dict()
    data["members"] = members
    data["shared_expenses"] = [e.to_dict() for e in expenses]
    data["settlements"] = [s.to_dict() for s in settlements]
    data["original_debts"] = compute_group_debt_pairs(group.id)
    return {"group": data}


@groups_bp.patch("/<uuid:group_id>")
@login_required
def update_group(group_id):
    _require_membership(group_id)
    group = db.session.get(Group, group_id)
    if group is None:
        raise ApiError("Grupo não encontrado", 404)

    data = request.get_json(silent=True) or {}
    if "name" in data:
        name = (data["name"] or "").strip()
        if not name:
            raise ApiError("Nome do grupo é obrigatório", 400)
        group.name = name
    if "simplify_debts" in data:
        group.simplify_debts = bool(data["simplify_debts"])
    if "icon" in data:
        group.icon = data["icon"] or "\U0001F465"
    if "color_hex" in data:
        group.color_hex = data["color_hex"] or "#0F5C5C"
    for key, value in _parse_group_settings(data).items():
        setattr(group, key, value)
    if "archived" in data:
        group.archived = bool(data["archived"])
    if "invite_enabled" in data:
        group.invite_enabled = bool(data["invite_enabled"])
    if (group.invite_enabled and not group.invite_token) or data.get("regenerate_invite"):
        group.invite_token = secrets.token_urlsafe(9)

    db.session.commit()
    return {"group": group.to_dict()}


@groups_bp.post("/<uuid:group_id>/members")
@login_required
def add_member(group_id):
    _require_membership(group_id)
    data = request.get_json(silent=True) or {}
    user_id = data.get("user_id")
    if not user_id:
        raise ApiError("Informe o usuário a adicionar", 400)

    if not are_friends(g.current_user.id, user_id):
        raise ApiError("Só é possível adicionar amigos aceitos ao grupo", 400)

    if _get_member(group_id, user_id) is not None:
        raise ApiError("Essa pessoa já é membro do grupo", 400)

    user = User.query.filter_by(id=user_id).first()
    if user is None or user.deleted_at is not None:
        raise ApiError("Usuário não encontrado", 404)

    member = GroupMember(group_id=group_id, user_id=user_id)
    db.session.add(member)
    db.session.commit()
    return {"member": member.to_dict()}, 201


@groups_bp.delete("/<uuid:group_id>/members/<uuid:user_id>")
@login_required
def remove_member(group_id, user_id):
    _require_membership(group_id)
    member = _get_member(group_id, user_id)
    if member is None:
        raise ApiError("Membro não encontrado", 404)

    net = compute_group_net_balances(group_id)
    # So' quem deve algo fica preso ao grupo: quem tem a receber ou esta quite pode sair.
    balance = net.get(user_id, 0)
    if balance < 0:
        raise ApiError("Quem ainda deve no grupo precisa acertar antes de sair", 400)

    db.session.delete(member)
    db.session.commit()
    return {"ok": True}


@groups_bp.post("/<uuid:group_id>/leave")
@login_required
def leave_group(group_id):
    """Sair do grupo sem exclui-lo: so' bloqueia quem ainda deve."""
    return _leave(group_id)


def _leave(group_id):
    _require_membership(group_id)
    member = _get_member(group_id, g.current_user.id)
    net = compute_group_net_balances(group_id)
    if net.get(g.current_user.id, 0) < 0:
        raise ApiError("Você ainda deve neste grupo. Acerte antes de sair.", 400)
    db.session.delete(member)
    db.session.commit()
    return {"ok": True}


def _invite_group(token):
    group = Group.query.filter_by(invite_token=token, invite_enabled=True).first()
    if group is None or group.archived:
        raise ApiError("Este convite não é mais válido", 404)
    return group


@groups_bp.get("/invite/<token>")
def preview_invite(token):
    """Publico: quem recebe o link ve o grupo antes de entrar ou criar conta."""
    group = _invite_group(token)
    creator = db.session.get(User, group.created_by)
    return {
        "group": {
            "name": group.name,
            "icon": group.icon,
            "color_hex": group.color_hex,
            "member_count": len(group.members),
            "currency": group.currency,
        },
        "inviter": {"name": creator.name if creator else ""},
    }


@groups_bp.post("/invite/<token>/join")
@login_required
def join_by_invite(token):
    group = _invite_group(token)
    if _get_member(group.id, g.current_user.id) is None:
        from app.routes.friends import find_friendship_between
        from app.models import Friendship

        # Quem entra pelo link vira amigo de todo mundo do grupo (menos quem nao tem conta).
        for member in list(group.members):
            other = member.user
            if other is None or other.is_placeholder or other.id == g.current_user.id:
                continue
            existing = find_friendship_between(g.current_user.id, other.id)
            if existing is None:
                db.session.add(
                    Friendship(
                        requester_id=other.id,
                        addressee_id=g.current_user.id,
                        status="accepted",
                        responded_at=dt.datetime.now(dt.timezone.utc),
                    )
                )
            elif existing.status != "accepted":
                existing.status = "accepted"
                existing.responded_at = dt.datetime.now(dt.timezone.utc)
        db.session.add(GroupMember(group_id=group.id, user_id=g.current_user.id))
        db.session.commit()
    return {"group": group.to_dict()}


@groups_bp.delete("/<uuid:group_id>")
@login_required
def delete_group(group_id):
    _require_membership(group_id)
    group = db.session.get(Group, group_id)
    if group is None:
        raise ApiError("Grupo não encontrado", 404)

    net = compute_group_net_balances(group_id)
    if any(balance != 0 for balance in net.values()):
        raise ApiError("Quite todos os saldos do grupo antes de excluí-lo", 400)

    expense_ids = [e.id for e in SharedExpense.query.filter_by(group_id=group_id).all()]
    if expense_ids:
        from app.models import ExpenseParticipant, ExpensePayer

        ExpenseParticipant.query.filter(ExpenseParticipant.shared_expense_id.in_(expense_ids)).delete(
            synchronize_session=False
        )
        ExpensePayer.query.filter(ExpensePayer.shared_expense_id.in_(expense_ids)).delete(synchronize_session=False)
        SharedExpense.query.filter(SharedExpense.id.in_(expense_ids)).delete(synchronize_session=False)

    Settlement.query.filter_by(group_id=group_id).delete(synchronize_session=False)
    GroupMember.query.filter_by(group_id=group_id).delete(synchronize_session=False)
    db.session.delete(group)
    db.session.commit()
    return {"ok": True}


@groups_bp.get("/<uuid:group_id>/simplify")
@login_required
def simplify_debts(group_id):
    _require_membership(group_id)
    transfers = simplify_group_debts(group_id)
    return {"transfers": transfers}
