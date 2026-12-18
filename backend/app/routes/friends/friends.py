import datetime as dt
import secrets
import uuid
from decimal import Decimal, InvalidOperation

from flask import Blueprint, g, request
from sqlalchemy import or_
from sqlalchemy.orm import selectinload

from app.core.auth_decorator import login_required
from app.core.errors import ApiError
from app.core.extensions import db
from app.models import Account, Charge, ExpenseParticipant, ExpensePayer, Friendship, GroupMember, Settlement, SharedExpense, User
from app.models.user import PLACEHOLDER_DOMAIN
from app.services.auth.auth_service import hash_password
from app.services.friends.split_service import (
    compute_friend_balances,
    compute_friend_pair_balance,
    compute_friend_total_balance,
    shared_groups_by_friend,
)
from app.services.friends.friends_service import are_friends, find_friendship_between, friend_pair
from app.core.validation import like_pattern

friends_bp = Blueprint("friends", __name__)


def _accepted_pairs(user_ids):
    """Amizades aceitas de um conjunto de pessoas: {pessoa: {amigos}} numa consulta so'."""
    if not user_ids:
        return {}
    rows = (
        db.session.query(Friendship.requester_id, Friendship.addressee_id)
        .filter(
            Friendship.status == "accepted",
            or_(Friendship.requester_id.in_(user_ids), Friendship.addressee_id.in_(user_ids)),
        )
        .all()
    )
    friends_of = {uid: set() for uid in user_ids}
    for a, b in rows:
        if a in friends_of:
            friends_of[a].add(b)
        if b in friends_of:
            friends_of[b].add(a)
    return friends_of


@friends_bp.get("/search")
@login_required
def search_users():
    """Busca de quem adicionar sem expor a base: pelo e-mail exato (qualquer pessoa)
    ou pelo nome, so' entre amigos de amigos e quem esta' nos mesmos grupos."""
    q = (request.args.get("q") or "").strip()
    if len(q) < 2:
        return {"users": []}

    me = g.current_user.id
    existing = Friendship.query.filter(or_(Friendship.requester_id == me, Friendship.addressee_id == me)).all()
    excluded_ids = {me}
    for f in existing:
        if f.status in ("pending", "accepted"):
            excluded_ids.add(f.requester_id)
            excluded_ids.add(f.addressee_id)
    my_friend_ids = {(f.addressee_id if f.requester_id == me else f.requester_id) for f in existing if f.status == "accepted"}

    base = User.query.filter(
        User.deleted_at.is_(None),
        User.is_placeholder.is_(False),
        User.id.notin_(excluded_ids),
    )
    by_email = "@" in q
    if by_email:
        users = base.filter(User.email == q.lower()).limit(1).all()
    else:
        my_group_ids = db.session.query(GroupMember.group_id).filter(GroupMember.user_id == me)
        group_mates = {uid for (uid,) in db.session.query(GroupMember.user_id).filter(GroupMember.group_id.in_(my_group_ids))}
        friends_of_friends = set().union(*_accepted_pairs(my_friend_ids).values()) if my_friend_ids else set()
        reachable = (group_mates | friends_of_friends) - excluded_ids
        if not reachable:
            return {"users": []}
        users = (
            base.filter(User.id.in_(reachable), User.name.ilike(like_pattern(q), escape="\\"))
            .order_by(User.name)
            .limit(20)
            .all()
        )

    friends_of = _accepted_pairs({u.id for u in users})
    result = []
    for u in users:
        result.append(
            {
                "id": str(u.id),
                "name": u.name,
                "avatar_url": u.avatar_url,
                # o e-mail so' volta para quem ja' o digitou inteiro
                "email": u.email if by_email else None,
                "mutual_friends": len(my_friend_ids & friends_of.get(u.id, set())),
            }
        )
    return {"users": result}


@friends_bp.get("/")
@login_required
def list_friends():
    accepted = Friendship.query.filter(
        Friendship.status == "accepted",
        or_(Friendship.requester_id == g.current_user.id, Friendship.addressee_id == g.current_user.id),
    ).options(selectinload(Friendship.requester), selectinload(Friendship.addressee)).all()

    me = g.current_user.id
    friends = [(f, f.addressee if f.requester_id == me else f.requester) for f in accepted]
    balances = compute_friend_balances(me, [friend.id for _, friend in friends])
    groups_by_friend = shared_groups_by_friend(me)

    result = []
    for f, friend in friends:
        data = friend.to_dict()
        balance_info = balances[friend.id]
        data["balance"] = balance_info["total"]
        data["balance_breakdown"] = balance_info["breakdown"]
        data["balances"] = balance_info["balances"]
        data["shared_groups"] = sorted(grp.name for grp in groups_by_friend.get(friend.id, []) if not grp.archived)
        data["friendship_id"] = str(f.id)
        # Perfil: a chave Pix e' compartilhada so' com amigos aceitos.
        data["pix_key_type"] = friend.pix_key_type
        data["pix_key"] = friend.pix_key
        data["friends_since"] = (f.responded_at or f.created_at).isoformat()
        data["auto_remind"] = f.remind_requester if f.requester_id == g.current_user.id else f.remind_addressee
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

    a_ids = {gm.group_id for gm in GroupMember.query.filter_by(user_id=user_a_id).all()}
    b_ids = {gm.group_id for gm in GroupMember.query.filter_by(user_id=user_b_id).all()}
    return a_ids & b_ids


@friends_bp.get("/<uuid:friend_user_id>/expenses")
@login_required
def friend_expenses(friend_user_id):
    if not are_friends(g.current_user.id, friend_user_id):
        raise ApiError("Vocês não são amigos", 404)

    low, high = friend_pair(g.current_user.id, friend_user_id)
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

    low, high = friend_pair(g.current_user.id, friend_user_id)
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
        if any(str(uid) == str(friend_user_id) for uid, _ in e.payer_amounts())
        or any(str(p.user_id) == str(friend_user_id) for p in e.participants)
    ]

    standalone_settlements = Settlement.query.filter_by(
        group_id=None, friend_user_low_id=low, friend_user_high_id=high, status="confirmed"
    ).all()
    group_settlements_all = (
        Settlement.query.filter(Settlement.group_id.in_(shared_group_ids), Settlement.status == "confirmed").all() if shared_group_ids else []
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


    accounts = Account.query.filter_by(user_id=friend_user_id, type="checking", archived=False).all()
    return {"accounts": [a.to_dict() for a in accounts]}


@friends_bp.get("/activity")
@login_required
def activity_feed():
    """As despesas e acertos mais recentes dos grupos e amigos do usuario. Cada
    consulta ja vem ordenada e limitada no banco: os N mais recentes da uniao
    estao sempre entre os N mais recentes de cada lado."""
    me = g.current_user.id
    limit = int(request.args.get("limit", 20))
    my_groups = db.session.query(GroupMember.group_id).filter(GroupMember.user_id == me)

    expenses = (
        SharedExpense.query.filter(
            or_(
                SharedExpense.group_id.in_(my_groups),
                db.and_(
                    SharedExpense.group_id.is_(None),
                    or_(SharedExpense.friend_user_low_id == me, SharedExpense.friend_user_high_id == me),
                ),
            )
        )
        .options(
            selectinload(SharedExpense.group),
            selectinload(SharedExpense.paid_by),
            selectinload(SharedExpense.participants).selectinload(ExpenseParticipant.user),
        )
        .order_by(SharedExpense.created_at.desc())
        .limit(limit)
        .all()
    )
    settlements = (
        Settlement.query.filter(
            Settlement.status == "confirmed",
            or_(
                Settlement.group_id.in_(my_groups),
                db.and_(
                    Settlement.group_id.is_(None),
                    or_(Settlement.friend_user_low_id == me, Settlement.friend_user_high_id == me),
                ),
            ),
        )
        .options(selectinload(Settlement.group), selectinload(Settlement.payer), selectinload(Settlement.receiver))
        .order_by(Settlement.created_at.desc())
        .limit(limit)
        .all()
    )

    items = [{"type": "expense", "created_at": e.created_at.isoformat(), "data": e.to_dict()} for e in expenses]
    items += [{"type": "settlement", "created_at": s.created_at.isoformat(), "data": s.to_dict()} for s in settlements]
    items.sort(key=lambda x: x["created_at"], reverse=True)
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

    reminders = []
    # Lembrete automatico: amigos com a opcao ligada que continuam devendo e nao
    # foram cobrados (nem dispensados) nos ultimos 7 dias.
    recent_cutoff = dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=7)
    auto_friendships = Friendship.query.filter(
        Friendship.status == "accepted",
        or_(
            db.and_(Friendship.requester_id == me, Friendship.remind_requester.is_(True)),
            db.and_(Friendship.addressee_id == me, Friendship.remind_addressee.is_(True)),
        ),
    ).all()
    due = Charge.query.filter(
        Charge.creditor_id == me,
        Charge.creditor_dismissed.is_(False),
        Charge.remind_at.isnot(None),
        Charge.remind_at <= dt.date.today(),
    ).order_by(Charge.remind_at).all()

    others = [f.addressee if f.requester_id == me else f.requester for f in auto_friendships]
    totals = {
        fid: info["total"]
        for fid, info in compute_friend_balances(me, [o.id for o in others] + [c.debtor_id for c in due]).items()
    }
    owing = [o for o in others if totals[o.id] > 0]
    recently_charged = (
        {
            row[0]
            for row in db.session.query(Charge.debtor_id).filter(
                Charge.creditor_id == me,
                Charge.debtor_id.in_([o.id for o in owing]),
                Charge.created_at >= recent_cutoff,
            )
        }
        if owing
        else set()
    )
    for other in owing:
        total = totals[other.id]
        if other.id not in recently_charged:
            reminders.append(
                {
                    "id": f"auto-{other.id}",
                    "auto": True,
                    "debtor_id": str(other.id),
                    "debtor": other.to_dict(),
                    "current_balance": total,
                }
            )

    for charge in due:
        total = totals[charge.debtor_id]
        if total > 0:
            reminders.append({**charge.to_dict(), "current_balance": total})

    return {"received": [c.to_dict() for c in received], "reminders": reminders}


@friends_bp.post("/<uuid:friend_user_id>/snooze-reminder")
@login_required
def snooze_auto_reminder(friend_user_id):
    """Dispensa o lembrete automatico por mais 7 dias (guarda um registro que o adia)."""
    if not are_friends(g.current_user.id, friend_user_id):
        raise ApiError("Vocês não são amigos", 404)
    db.session.add(
        Charge(
            creditor_id=g.current_user.id,
            debtor_id=friend_user_id,
            amount=Decimal("0.01"),
            message="(lembrete dispensado)",
            channel="snooze",
            creditor_dismissed=True,
        )
    )
    db.session.commit()
    return {"ok": True}


@friends_bp.patch("/<uuid:friend_user_id>/prefs")
@login_required
def update_friend_prefs(friend_user_id):
    friendship = find_friendship_between(g.current_user.id, friend_user_id)
    if friendship is None or friendship.status != "accepted":
        raise ApiError("Vocês não são amigos", 404)
    data = request.get_json(silent=True) or {}
    if "auto_remind" in data:
        value = bool(data["auto_remind"])
        if friendship.requester_id == g.current_user.id:
            friendship.remind_requester = value
        else:
            friendship.remind_addressee = value
    db.session.commit()
    return {"ok": True}


@friends_bp.delete("/<uuid:friend_user_id>")
@login_required
def remove_friend(friend_user_id):
    """Remove a amizade. O historico dos grupos em comum permanece; so' as
    despesas avulsas ficam sem par, entao exigimos que estejam quitadas."""
    friendship = find_friendship_between(g.current_user.id, friend_user_id)
    if friendship is None or friendship.status != "accepted":
        raise ApiError("Vocês não são amigos", 404)
    if compute_friend_pair_balance(g.current_user.id, friend_user_id) != 0:
        raise ApiError("Acerte as despesas avulsas antes de remover este amigo", 400)
    db.session.delete(friendship)
    db.session.flush()
    _drop_orphan_placeholder(friend_user_id)
    db.session.commit()
    return {"ok": True}


def _drop_orphan_placeholder(user_id):
    """Pessoa sem conta que ficou sem nenhum amigo e sem historico (grupo, despesa, acerto, cobranca) deixa de existir."""
    person = db.session.get(User, user_id)
    if person is None or not person.is_placeholder:
        return
    uid = person.id
    in_use = (
        db.session.query(Friendship.id).filter((Friendship.requester_id == uid) | (Friendship.addressee_id == uid)).first()
        or db.session.query(GroupMember.id).filter(GroupMember.user_id == uid).first()
        or db.session.query(ExpenseParticipant.id).filter(ExpenseParticipant.user_id == uid).first()
        or db.session.query(ExpensePayer.id).filter(ExpensePayer.user_id == uid).first()
        or db.session.query(SharedExpense.id)
        .filter((SharedExpense.paid_by_id == uid) | (SharedExpense.created_by == uid))
        .first()
        or db.session.query(Settlement.id)
        .filter((Settlement.payer_id == uid) | (Settlement.receiver_id == uid) | (Settlement.created_by_id == uid))
        .first()
        or db.session.query(Charge.id).filter((Charge.creditor_id == uid) | (Charge.debtor_id == uid)).first()
    )
    if not in_use:
        db.session.delete(person)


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


@friends_bp.delete("/requests/<uuid:request_id>")
@login_required
def cancel_request(request_id):
    """Quem enviou o pedido pode cancelá-lo enquanto estiver pendente."""
    friendship = Friendship.query.filter_by(id=request_id, requester_id=g.current_user.id, status="pending").first()
    if friendship is None:
        raise ApiError("Solicitação não encontrada", 404)
    db.session.delete(friendship)
    db.session.commit()
    return {"ok": True}


@friends_bp.post("/placeholder")
@login_required
def create_placeholder():
    """Adiciona alguem que ainda nao tem conta. Vira amigo na hora (entra em
    despesas e grupos); se informar o e-mail, o cadastro futuro com ele se vincula."""
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    email = (data.get("email") or "").strip().lower()
    phone = (data.get("phone") or "").strip()
    if not name:
        raise ApiError("Informe o nome", 400)
    if len(name) > 120 or len(phone) > 40:
        raise ApiError("Dados muito longos", 400)
    if email:
        if "@" not in email or len(email) > 200:
            raise ApiError("Informe um e-mail válido", 400)
        taken = User.query.filter_by(email=email).first()
        if taken is not None:
            raise ApiError(
                "Já existe alguém com este e-mail. Busque pelo nome ou e-mail para enviar o pedido.", 409
            )
    else:
        email = f"{uuid.uuid4().hex}{PLACEHOLDER_DOMAIN}"

    person = User(
        name=name,
        email=email,
        phone=phone or None,
        is_placeholder=True,
        password_hash=hash_password(secrets.token_urlsafe(32)),
    )
    db.session.add(person)
    db.session.flush()
    db.session.add(
        Friendship(
            requester_id=g.current_user.id,
            addressee_id=person.id,
            status="accepted",
            responded_at=dt.datetime.now(dt.timezone.utc),
        )
    )
    db.session.commit()
    return {"user": person.to_dict()}, 201


LINK_DAYS = 30


def _ensure_friend_link(user, force=False):
    now = dt.datetime.now(dt.timezone.utc)
    if force or not user.friend_link_token or not user.friend_link_expires_at or user.friend_link_expires_at <= now:
        user.friend_link_token = secrets.token_urlsafe(9)
        user.friend_link_expires_at = now + dt.timedelta(days=LINK_DAYS)
        db.session.commit()
    return {"token": user.friend_link_token, "expires_at": user.friend_link_expires_at.isoformat()}


@friends_bp.get("/link")
@login_required
def get_friend_link():
    return _ensure_friend_link(g.current_user)


@friends_bp.post("/link/regenerate")
@login_required
def regenerate_friend_link():
    return _ensure_friend_link(g.current_user, force=True)


def _owner_of_link(token):
    owner = User.query.filter_by(friend_link_token=token).first()
    now = dt.datetime.now(dt.timezone.utc)
    if owner is None or owner.deleted_at is not None or not owner.friend_link_expires_at or owner.friend_link_expires_at <= now:
        raise ApiError("Este link não é mais válido", 404)
    return owner


@friends_bp.get("/link/<token>")
def preview_friend_link(token):
    """Publico: mostra de quem e' o convite antes de a pessoa entrar ou criar conta."""
    owner = _owner_of_link(token)
    return {"inviter": {"name": owner.name}}


@friends_bp.post("/link/<token>/accept")
@login_required
def accept_friend_link(token):
    owner = _owner_of_link(token)
    if owner.id == g.current_user.id:
        raise ApiError("Este é o seu próprio link", 400)
    existing = find_friendship_between(owner.id, g.current_user.id)
    if existing is None:
        db.session.add(
            Friendship(
                requester_id=owner.id,
                addressee_id=g.current_user.id,
                status="accepted",
                responded_at=dt.datetime.now(dt.timezone.utc),
            )
        )
    elif existing.status != "accepted":
        existing.status = "accepted"
        existing.responded_at = dt.datetime.now(dt.timezone.utc)
    db.session.commit()
    return {"friend": owner.to_dict()}
