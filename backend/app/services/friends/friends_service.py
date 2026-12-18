"""Amizades: busca de pessoas, pedidos, lista com saldos, historico com um amigo,
pessoas sem conta, link de convite e o escopo de uma divisao (grupo ou par de amigos),
usado pelas rotas de amigos, grupos, despesas divididas e acertos."""

import datetime as dt
import secrets
import uuid

from sqlalchemy import or_
from sqlalchemy.orm import selectinload

from app.core.errors import ApiError
from app.core.extensions import db
from app.core.validation import like_pattern
from app.models import Account, Charge, ExpenseParticipant, ExpensePayer, Friendship, GroupMember, Settlement, SharedExpense, User
from app.models.user import PLACEHOLDER_DOMAIN
from app.services.auth.auth_service import hash_password
from app.services.friends.split_service import compute_friend_balances, compute_friend_pair_balance, shared_groups_by_friend

LINK_DAYS = 30


def _now():
    return dt.datetime.now(dt.timezone.utc)


# --- base: par de amigos e escopo ---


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


def require_friend(user_id, friend_user_id):
    if not are_friends(user_id, friend_user_id):
        raise ApiError("Vocês não são amigos", 404)


def _accepted_friendship(user_id, friend_user_id):
    friendship = find_friendship_between(user_id, friend_user_id)
    if friendship is None or friendship.status != "accepted":
        raise ApiError("Vocês não são amigos", 404)
    return friendship


def friend_pair(user_a_id, user_b_id):
    """(menor, maior): ordem fixa com que o par de amigos e gravado."""
    return sorted([user_a_id, user_b_id], key=str)


def resolve_scope(data, user_id, missing_message):
    """(group_id, friend_low, friend_high, ids permitidos em texto) a partir do
    payload: um grupo do qual o usuario e membro ou um amigo aceito, nunca os dois."""
    group_id = data.get("group_id")
    friend_user_id = data.get("friend_user_id")

    if group_id and friend_user_id:
        raise ApiError("Informe apenas grupo ou amigo, não os dois", 400)

    if group_id:
        member_ids = {str(row[0]) for row in db.session.query(GroupMember.user_id).filter_by(group_id=group_id)}
        if str(user_id) not in member_ids:
            raise ApiError("Grupo não encontrado", 404)
        return group_id, None, None, member_ids

    if friend_user_id:
        if not are_friends(user_id, friend_user_id):
            raise ApiError("Vocês não são amigos", 404)
        low, high = friend_pair(user_id, friend_user_id)
        return None, low, high, {str(user_id), str(friend_user_id)}

    raise ApiError(missing_message, 400)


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


# --- busca e lista ---


def search_users(user_id, q):
    """Busca de quem adicionar sem expor a base: pelo e-mail exato (qualquer pessoa)
    ou pelo nome, so' entre amigos de amigos e quem esta' nos mesmos grupos."""
    q = (q or "").strip()
    if len(q) < 2:
        return []

    me = user_id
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
            return []
        users = (
            base.filter(User.id.in_(reachable), User.name.ilike(like_pattern(q), escape="\\"))
            .order_by(User.name)
            .limit(20)
            .all()
        )

    friends_of = _accepted_pairs({u.id for u in users})
    return [
        {
            "id": str(u.id),
            "name": u.name,
            "avatar_url": u.avatar_url,
            # o e-mail so' volta para quem ja' o digitou inteiro
            "email": u.email if by_email else None,
            "mutual_friends": len(my_friend_ids & friends_of.get(u.id, set())),
        }
        for u in users
    ]


def list_friends(user_id):
    """Amigos aceitos com saldo (total, por moeda e por grupo), grupos em comum e chave Pix."""
    accepted = Friendship.query.filter(
        Friendship.status == "accepted",
        or_(Friendship.requester_id == user_id, Friendship.addressee_id == user_id),
    ).options(selectinload(Friendship.requester), selectinload(Friendship.addressee)).all()

    friends = [(f, f.addressee if f.requester_id == user_id else f.requester) for f in accepted]
    balances = compute_friend_balances(user_id, [friend.id for _, friend in friends])
    groups_by_friend = shared_groups_by_friend(user_id)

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
        data["auto_remind"] = f.remind_requester if f.requester_id == user_id else f.remind_addressee
        result.append(data)
    return result


# --- pedidos de amizade ---


def list_requests(user_id):
    sent = Friendship.query.filter_by(requester_id=user_id, status="pending").all()
    received = Friendship.query.filter_by(addressee_id=user_id, status="pending").all()
    return {
        "sent": [{**f.to_dict(), "addressee": f.addressee.to_dict()} for f in sent],
        "received": [{**f.to_dict(), "requester": f.requester.to_dict()} for f in received],
    }


def send_request(user_id, addressee_id):
    if not addressee_id:
        raise ApiError("Informe o usuário a adicionar", 400)
    if str(addressee_id) == str(user_id):
        raise ApiError("Você não pode adicionar a si mesmo", 400)

    addressee = User.query.filter_by(id=addressee_id).first()
    if addressee is None or addressee.deleted_at is not None:
        raise ApiError("Usuário não encontrado", 404)

    existing = find_friendship_between(user_id, addressee_id)
    if existing is not None:
        if existing.status == "accepted":
            raise ApiError("Você já é amigo dessa pessoa", 400)
        if existing.status == "pending":
            raise ApiError("Já existe uma solicitação pendente", 400)

    friendship = Friendship(requester_id=user_id, addressee_id=addressee_id, status="pending")
    db.session.add(friendship)
    db.session.commit()
    return friendship


def respond_request(user_id, request_id, accept):
    """Quem recebeu o pedido aceita ou recusa."""
    friendship = Friendship.query.filter_by(id=request_id, addressee_id=user_id, status="pending").first()
    if friendship is None:
        raise ApiError("Solicitação não encontrada", 404)
    friendship.status = "accepted" if accept else "rejected"
    friendship.responded_at = _now()
    db.session.commit()
    return friendship


def cancel_request(user_id, request_id):
    """Quem enviou o pedido pode cancelá-lo enquanto estiver pendente."""
    friendship = Friendship.query.filter_by(id=request_id, requester_id=user_id, status="pending").first()
    if friendship is None:
        raise ApiError("Solicitação não encontrada", 404)
    db.session.delete(friendship)
    db.session.commit()


# --- um amigo ---


def _shared_group_ids(user_a_id, user_b_id):
    a_ids = {gm.group_id for gm in GroupMember.query.filter_by(user_id=user_a_id).all()}
    b_ids = {gm.group_id for gm in GroupMember.query.filter_by(user_id=user_b_id).all()}
    return a_ids & b_ids


def friend_expenses(user_id, friend_user_id):
    """Despesas avulsas do par + as dos grupos em comum, mais recentes primeiro."""
    require_friend(user_id, friend_user_id)
    low, high = friend_pair(user_id, friend_user_id)
    standalone = SharedExpense.query.filter_by(group_id=None, friend_user_low_id=low, friend_user_high_id=high).all()

    shared_group_ids = _shared_group_ids(user_id, friend_user_id)
    group_expenses = (
        SharedExpense.query.filter(SharedExpense.group_id.in_(shared_group_ids)).all() if shared_group_ids else []
    )
    return sorted(standalone + group_expenses, key=lambda e: e.date, reverse=True)


def friend_history(user_id, friend_user_id):
    """Despesas e acertos entre voce e esse amigo (avulsos + de grupos em comum),
    unificados numa unica linha do tempo -- para que a soma da lista sempre bata
    com o saldo total mostrado (que tambem soma os acertos ja registrados)."""
    require_friend(user_id, friend_user_id)
    low, high = friend_pair(user_id, friend_user_id)
    shared_group_ids = _shared_group_ids(user_id, friend_user_id)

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
    return items


def friend_accounts(user_id, friend_user_id):
    """Contas do amigo disponiveis para ele escolher em acertos/vinculos que ELE mesmo
    confirma (o front usa isso apenas para exibir; a escrita real sempre exige que o
    usuario logado seja o dono da conta)."""
    require_friend(user_id, friend_user_id)
    return Account.query.filter_by(user_id=friend_user_id, type="checking", archived=False).all()


def activity_feed(user_id, limit):
    """As despesas e acertos mais recentes dos grupos e amigos do usuario. Cada
    consulta ja vem ordenada e limitada no banco: os N mais recentes da uniao
    estao sempre entre os N mais recentes de cada lado."""
    me = user_id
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
    return items[:limit]


def update_prefs(user_id, friend_user_id, data):
    """Preferencias minhas sobre esse amigo (hoje: lembrete automatico de cobranca)."""
    friendship = _accepted_friendship(user_id, friend_user_id)
    if "auto_remind" in data:
        value = bool(data["auto_remind"])
        if friendship.requester_id == user_id:
            friendship.remind_requester = value
        else:
            friendship.remind_addressee = value
    db.session.commit()


def remove_friend(user_id, friend_user_id):
    """Remove a amizade. O historico dos grupos em comum permanece; so' as
    despesas avulsas ficam sem par, entao exigimos que estejam quitadas."""
    friendship = _accepted_friendship(user_id, friend_user_id)
    if compute_friend_pair_balance(user_id, friend_user_id) != 0:
        raise ApiError("Acerte as despesas avulsas antes de remover este amigo", 400)
    db.session.delete(friendship)
    db.session.flush()
    _drop_orphan_placeholder(friend_user_id)
    db.session.commit()


# --- pessoas sem conta ---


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


def create_placeholder(user_id, data):
    """Adiciona alguem que ainda nao tem conta. Vira amigo na hora (entra em
    despesas e grupos); se informar o e-mail, o cadastro futuro com ele se vincula."""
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
    db.session.add(Friendship(requester_id=user_id, addressee_id=person.id, status="accepted", responded_at=_now()))
    db.session.commit()
    return person


# --- link de convite ---


def ensure_friend_link(user, force=False):
    """Link pessoal de amizade (vale LINK_DAYS dias); gera outro se venceu ou se pedido."""
    now = _now()
    if force or not user.friend_link_token or not user.friend_link_expires_at or user.friend_link_expires_at <= now:
        user.friend_link_token = secrets.token_urlsafe(9)
        user.friend_link_expires_at = now + dt.timedelta(days=LINK_DAYS)
        db.session.commit()
    return {"token": user.friend_link_token, "expires_at": user.friend_link_expires_at.isoformat()}


def owner_of_link(token):
    owner = User.query.filter_by(friend_link_token=token).first()
    if owner is None or owner.deleted_at is not None or not owner.friend_link_expires_at or owner.friend_link_expires_at <= _now():
        raise ApiError("Este link não é mais válido", 404)
    return owner


def accept_friend_link(user_id, token):
    """Quem abre o link vira amigo do dono na hora. Devolve o dono."""
    owner = owner_of_link(token)
    if owner.id == user_id:
        raise ApiError("Este é o seu próprio link", 400)
    existing = find_friendship_between(owner.id, user_id)
    if existing is None:
        db.session.add(Friendship(requester_id=owner.id, addressee_id=user_id, status="accepted", responded_at=_now()))
    elif existing.status != "accepted":
        existing.status = "accepted"
        existing.responded_at = _now()
    db.session.commit()
    return owner
