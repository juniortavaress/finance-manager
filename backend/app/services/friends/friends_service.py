"""Amizades e escopo de uma divisao (grupo ou par de amigos), usados pelas rotas
de amigos, grupos, despesas divididas e acertos."""

from sqlalchemy import or_

from app.core.errors import ApiError
from app.core.extensions import db
from app.models import Friendship, GroupMember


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
