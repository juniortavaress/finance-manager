import datetime as dt

from flask import Blueprint, g, request
from sqlalchemy import or_

from app.auth_decorator import login_required
from app.errors import ApiError
from app.extensions import db
from decimal import Decimal, InvalidOperation

from app.models import Charge, Friendship, Group, SharedExpense, Settlement, User
from app.validation import like_pattern
from app.services.split_service import compute_friend_total_balance

friends_bp = Blueprint("friends", __name__)


def find_friendship_between(user_a_id, user_b_id):
    return Friendship.query.filter(
        or_(
            db.and_(Friendship.requester_id == user_a_id, Friendship.addressee_id == user_b_id),
            db.and_(Friendship.requester_id == user_b_id, Friendship.addressee_id == user_a_id),
        )
    ).first()


def are_friends(user_a_id, user_b_id):
    friendship = find_friendship_between(user_a_id, user_b_id)
    return friendship is not None and friendship.status == "accepted"


def _friend_pair(user_a_id, user_b_id):
    return sorted([user_a_id, user_b_id], key=str)


@friends_bp.get("/search")
@login_required
def search_users():
    q = (request.args.get("q") or "").strip()
    if len(q) < 2:
        return {"users": []}

    existing = Friendship.query.filter(
        or_(Friendship.requester_id == g.current_user.id, Friendship.addressee_id == g.current_user.id)
    ).all()
    excluded_ids = {g.current_user.id}
    for f in existing:
        if f.status in ("pending", "accepted"):
            excluded_ids.add(f.requester_id)
            excluded_ids.add(f.addressee_id)

    users = (
        User.query.filter(
            User.deleted_at.is_(None),
            User.id.notin_(excluded_ids),
            or_(User.name.ilike(like_pattern(q), escape="\\"), User.email.ilike(like_pattern(q), escape="\\")),
        )
        .limit(20)
        .all()
    )
    return {"users": [u.to_dict() for u in users]}


@friends_bp.get("/")
@login_required
def list_friends():
    accepted = Friendship.query.filter(
        Friendship.status == "accepted",
        or_(Friendship.requester_id == g.current_user.id, Friendship.addressee_id == g.current_user.id),
    ).all()

    result = []
    for f in accepted:
        friend = f.addressee if f.requester_id == g.current_user.id else f.requester
        data = friend.to_dict()
        balance_info = compute_friend_total_balance(g.current_user.id, friend.id)
        data["balance"] = balance_info["total"]
        data["balance_breakdown"] = balance_info["breakdown"]
        data["balances"] = balance_info["balances"]
        shared = _shared_group_ids(g.current_user.id, friend.id)
        data["shared_groups"] = (
            [grp.name for grp in Group.query.filter(Group.id.in_(shared), Group.archived.is_(False)).order_by(Group.name)]
            if shared
            else []
        )
        data["friendship_id"] = str(f.id)
        result.append(data)
    return {"friends": result}


@friends_bp.get("/requests")
@login_required
def list_requests():
    sent = Friendship.query.filter_by(requester_id=g.current_user.id, status="pending").all()
    received = Friendship.query.filter_by(addressee_id=g.current_user.id, status="pending").all()
    return {
        "sent": [{**f.to_dict(), "addressee": f.addressee.to_dict()} for f in sent],
        "received": [{**f.to_dict(), "requester": f.requester.to_dict()} for f in received],
    }


@friends_bp.post("/requests")
@login_required
def send_request():
    data = request.get_json(silent=True) or {}
    addressee_id = data.get("addressee_id")
    if not addressee_id:
        raise ApiError("Informe o usuário a adicionar", 400)
    if str(addressee_id) == str(g.current_user.id):
        raise ApiError("Você não pode adicionar a si mesmo", 400)

    addressee = User.query.filter_by(id=addressee_id).first()
    if addressee is None or addressee.deleted_at is not None:
        raise ApiError("Usuário não encontrado", 404)

    existing = find_friendship_between(g.current_user.id, addressee_id)
    if existing is not None:
        if existing.status == "accepted":
            raise ApiError("Você já é amigo dessa pessoa", 400)
        if existing.status == "pending":
            raise ApiError("Já existe uma solicitação pendente", 400)

    friendship = Friendship(requester_id=g.current_user.id, addressee_id=addressee_id, status="pending")
    db.session.add(friendship)
    db.session.commit()
    return {"friendship": friendship.to_dict()}, 201


@friends_bp.post("/requests/<uuid:request_id>/accept")
@login_required
def accept_request(request_id):
    friendship = Friendship.query.filter_by(id=request_id, addressee_id=g.current_user.id, status="pending").first()
    if friendship is None:
        raise ApiError("Solicitação não encontrada", 404)

    friendship.status = "accepted"
    friendship.responded_at = dt.datetime.now(dt.timezone.utc)
    db.session.commit()
    return {"friendship": friendship.to_dict()}


@friends_bp.post("/requests/<uuid:request_id>/reject")
@login_required
def reject_request(request_id):
    friendship = Friendship.query.filter_by(id=request_id, addressee_id=g.current_user.id, status="pending").first()
    if friendship is None:
        raise ApiError("Solicitação não encontrada", 404)

    friendship.status = "rejected"
    friendship.responded_at = dt.datetime.now(dt.timezone.utc)
    db.session.commit()
    return {"friendship": friendship.to_dict()}


def _shared_group_ids(user_a_id, user_b_id):
    from app.models import GroupMember

    a_ids = {gm.group_id for gm in GroupMember.query.filter_by(user_id=user_a_id).all()}
    b_ids = {gm.group_id for gm in GroupMember.query.filter_by(user_id=user_b_id).all()}
    return a_ids & b_ids


@friends_bp.get("/<uuid:friend_user_id>/expenses")
@login_required
def friend_expenses(friend_user_id):
    if not are_friends(g.current_user.id, friend_user_id):
        raise ApiError("Vocês não são amigos", 404)

    low, high = _friend_pair(g.current_user.id, friend_user_id)
    standalone = SharedExpense.query.filter_by(group_id=None, friend_user_low_id=low, friend_user_high_id=high).all()

    shared_group_ids = _shared_group_ids(g.current_user.id, friend_user_id)
    group_expenses = (
        SharedExpense.query.filter(SharedExpense.group_id.in_(shared_group_ids)).all() if shared_group_ids else []
    )

    expenses = sorted(standalone + group_expenses, key=lambda e: e.date, reverse=True)
    return {"shared_expenses": [e.to_dict() for e in expenses]}


@friends_bp.get("/<uuid:friend_user_id>/history")
@login_required
def friend_history(friend_user_id):
    """Despesas e acertos entre voce e esse amigo (avulsos + de grupos em comum),
    unificados numa unica linha do tempo -- para que a soma da lista sempre bata
    com o saldo total mostrado (que tambem soma os acertos ja registrados)."""
    if not are_friends(g.current_user.id, friend_user_id):
        raise ApiError("Vocês não são amigos", 404)

    low, high = _friend_pair(g.current_user.id, friend_user_id)
    shared_group_ids = _shared_group_ids(g.current_user.id, friend_user_id)

    standalone_expenses = SharedExpense.query.filter_by(
        group_id=None, friend_user_low_id=low, friend_user_high_id=high
    ).all()
    group_expenses_all = (
        SharedExpense.query.filter(SharedExpense.group_id.in_(shared_group_ids)).all() if shared_group_ids else []
    )
    group_expenses = [
        e
        for e in group_expenses_all
        if str(e.paid_by_id) == str(friend_user_id)
        or any(str(p.user_id) == str(friend_user_id) for p in e.participants)
    ]

    standalone_settlements = Settlement.query.filter_by(
        group_id=None, friend_user_low_id=low, friend_user_high_id=high
    ).all()
    group_settlements_all = (
        Settlement.query.filter(Settlement.group_id.in_(shared_group_ids)).all() if shared_group_ids else []
    )
    group_settlements = [
        s
        for s in group_settlements_all
        if str(s.payer_id) == str(friend_user_id) or str(s.receiver_id) == str(friend_user_id)
    ]

    items = [
        {"type": "expense", "date": e.date.isoformat(), "created_at": e.created_at, "data": e.to_dict()}
        for e in standalone_expenses + group_expenses
    ]
    items += [
        {"type": "settlement", "date": s.date.isoformat(), "created_at": s.created_at, "data": s.to_dict()}
        for s in standalone_settlements + group_settlements
    ]
    items.sort(key=lambda x: x["created_at"], reverse=True)
    for item in items:
        del item["created_at"]
    return {"history": items}


@friends_bp.get("/<uuid:friend_user_id>/balance")
@login_required
def friend_balance(friend_user_id):
    if not are_friends(g.current_user.id, friend_user_id):
        raise ApiError("Vocês não são amigos", 404)

    return compute_friend_total_balance(g.current_user.id, friend_user_id)


@friends_bp.get("/<uuid:friend_user_id>/accounts")
@login_required
def friend_accounts(friend_user_id):
    """Contas do amigo disponiveis para ele escolher em acertos/vinculos que ELE mesmo
    confirma (o front usa isso apenas para exibir; a escrita real sempre exige que o
    usuario logado seja o dono da conta)."""
    if not are_friends(g.current_user.id, friend_user_id):
        raise ApiError("Vocês não são amigos", 404)

    from app.models import Account

    accounts = Account.query.filter_by(user_id=friend_user_id, type="checking", archived=False).all()
    return {"accounts": [a.to_dict() for a in accounts]}


@friends_bp.get("/activity")
@login_required
def activity_feed():
    from app.models import GroupMember

    my_group_ids = [
        gm.group_id for gm in GroupMember.query.filter_by(user_id=g.current_user.id).all()
    ]

    group_expenses = (
        SharedExpense.query.filter(SharedExpense.group_id.in_(my_group_ids)).all() if my_group_ids else []
    )
    pair_expenses = SharedExpense.query.filter(
        SharedExpense.group_id.is_(None),
        or_(
            SharedExpense.friend_user_low_id == g.current_user.id,
            SharedExpense.friend_user_high_id == g.current_user.id,
        ),
    ).all()

    group_settlements = (
        Settlement.query.filter(Settlement.group_id.in_(my_group_ids)).all() if my_group_ids else []
    )
    pair_settlements = Settlement.query.filter(
        Settlement.group_id.is_(None),
        or_(
            Settlement.friend_user_low_id == g.current_user.id,
            Settlement.friend_user_high_id == g.current_user.id,
        ),
    ).all()

    items = []
    for e in group_expenses + pair_expenses:
        items.append({"type": "expense", "created_at": e.created_at.isoformat(), "data": e.to_dict()})
    for s in group_settlements + pair_settlements:
        items.append({"type": "settlement", "created_at": s.created_at.isoformat(), "data": s.to_dict()})

    items.sort(key=lambda x: x["created_at"], reverse=True)
    limit = int(request.args.get("limit", 20))
    return {"activity": items[:limit]}


CHARGE_CHANNELS = {"whatsapp", "email", "notification", "copy"}


@friends_bp.post("/<uuid:friend_user_id>/charges")
@login_required
def create_charge(friend_user_id):
    """Registra uma cobranca ao amigo. O texto ja vem montado do app; aqui so'
    guardamos (para o lembrete e, no canal `notification`, para o amigo ver)."""
    if not are_friends(g.current_user.id, friend_user_id):
        raise ApiError("Vocês não são amigos", 404)

    data = request.get_json(silent=True) or {}
    try:
        amount = Decimal(str(data.get("amount")))
    except (InvalidOperation, TypeError):
        raise ApiError("Informe o valor da cobrança", 400)
    if amount <= 0:
        raise ApiError("O valor da cobrança deve ser maior que zero", 400)

    message = (data.get("message") or "").strip()
    if not message:
        raise ApiError("Escreva a mensagem da cobrança", 400)
    if len(message) > 2000:
        raise ApiError("Mensagem muito longa", 400)

    channel = data.get("channel")
    if channel not in CHARGE_CHANNELS:
        raise ApiError("Canal inválido", 400)

    remind_in_days = data.get("remind_in_days")
    remind_at = None
    if remind_in_days:
        try:
            days = int(remind_in_days)
        except (TypeError, ValueError):
            raise ApiError("Prazo do lembrete inválido", 400)
        if not 1 <= days <= 90:
            raise ApiError("Prazo do lembrete inválido", 400)
        remind_at = dt.date.today() + dt.timedelta(days=days)

    charge = Charge(
        creditor_id=g.current_user.id,
        debtor_id=friend_user_id,
        amount=amount,
        message=message,
        channel=channel,
        remind_at=remind_at,
    )
    db.session.add(charge)
    db.session.commit()
    return {"charge": charge.to_dict()}, 201


@friends_bp.get("/charges")
@login_required
def list_charges():
    """`received`: cobrancas enviadas a mim pelo app e ainda nao dispensadas.
    `reminders`: cobrancas minhas cujo lembrete venceu e o amigo ainda me deve."""
    me = g.current_user.id
    received = (
        Charge.query.filter_by(debtor_id=me, channel="notification", debtor_dismissed=False)
        .order_by(Charge.created_at.desc())
        .all()
    )

    due = Charge.query.filter(
        Charge.creditor_id == me,
        Charge.creditor_dismissed.is_(False),
        Charge.remind_at.isnot(None),
        Charge.remind_at <= dt.date.today(),
    ).order_by(Charge.remind_at).all()
    reminders = []
    for charge in due:
        total = compute_friend_total_balance(me, charge.debtor_id)["total"]
        if total > 0:
            reminders.append({**charge.to_dict(), "current_balance": total})

    return {"received": [c.to_dict() for c in received], "reminders": reminders}


@friends_bp.post("/charges/<uuid:charge_id>/dismiss")
@login_required
def dismiss_charge(charge_id):
    charge = db.session.get(Charge, charge_id)
    me = g.current_user.id
    if charge is None or me not in (charge.creditor_id, charge.debtor_id):
        raise ApiError("Cobrança não encontrada", 404)
    if charge.debtor_id == me:
        charge.debtor_dismissed = True
    else:
        charge.creditor_dismissed = True
    db.session.commit()
    return {"ok": True}
