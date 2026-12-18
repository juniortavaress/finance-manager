"""Cobrancas a amigos: registro, lembretes (manuais e automaticos), adiar e dispensar."""

import datetime as dt
from decimal import Decimal, InvalidOperation

from sqlalchemy import or_

from app.core.errors import ApiError
from app.core.extensions import db
from app.models import Charge, Friendship
from app.services.friends.friends_service import require_friend
from app.services.friends.split_service import compute_friend_balances

CHARGE_CHANNELS = {"whatsapp", "email", "notification", "copy"}


def create_charge(user_id, friend_user_id, data):
    """Registra uma cobranca ao amigo. O texto ja vem montado do app; aqui so'
    guardamos (para o lembrete e, no canal `notification`, para o amigo ver)."""
    require_friend(user_id, friend_user_id)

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
        creditor_id=user_id,
        debtor_id=friend_user_id,
        amount=amount,
        message=message,
        channel=channel,
        remind_at=remind_at,
    )
    db.session.add(charge)
    db.session.commit()
    return charge


def list_charges(user_id):
    """`received`: cobrancas enviadas a mim pelo app e ainda nao dispensadas.
    `reminders`: cobrancas minhas cujo lembrete venceu e o amigo ainda me deve."""
    me = user_id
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


def snooze_auto_reminder(user_id, friend_user_id):
    """Dispensa o lembrete automatico por mais 7 dias (guarda um registro que o adia)."""
    require_friend(user_id, friend_user_id)
    db.session.add(
        Charge(
            creditor_id=user_id,
            debtor_id=friend_user_id,
            amount=Decimal("0.01"),
            message="(lembrete dispensado)",
            channel="snooze",
            creditor_dismissed=True,
        )
    )
    db.session.commit()


def dismiss_charge(user_id, charge_id):
    """Some da lista de quem dispensou (devedor ou credor), sem apagar para o outro."""
    charge = db.session.get(Charge, charge_id)
    if charge is None or user_id not in (charge.creditor_id, charge.debtor_id):
        raise ApiError("Cobrança não encontrada", 404)
    if charge.debtor_id == user_id:
        charge.debtor_dismissed = True
    else:
        charge.creditor_dismissed = True
    db.session.commit()
