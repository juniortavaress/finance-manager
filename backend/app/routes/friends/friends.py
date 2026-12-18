"""Rotas de amigos (/api/friends). A regra fica em services/friends (friends_service e charge_service)."""

from flask import Blueprint, g, request

from app.core.auth_decorator import login_required
from app.services.friends import charge_service, friends_service as svc
from app.services.friends.split_service import compute_friend_total_balance

friends_bp = Blueprint("friends", __name__)


def _body():
    return request.get_json(silent=True) or {}


def _me():
    return g.current_user.id


@friends_bp.get("/search")
@login_required
def search_users():
    return {"users": svc.search_users(_me(), request.args.get("q"))}


@friends_bp.get("/")
@login_required
def list_friends():
    return {"friends": svc.list_friends(_me())}


# --- pedidos ---


@friends_bp.get("/requests")
@login_required
def list_requests():
    return svc.list_requests(_me())


@friends_bp.post("/requests")
@login_required
def send_request():
    return {"friendship": svc.send_request(_me(), _body().get("addressee_id")).to_dict()}, 201


@friends_bp.post("/requests/<uuid:request_id>/accept")
@login_required
def accept_request(request_id):
    return {"friendship": svc.respond_request(_me(), request_id, accept=True).to_dict()}


@friends_bp.post("/requests/<uuid:request_id>/reject")
@login_required
def reject_request(request_id):
    return {"friendship": svc.respond_request(_me(), request_id, accept=False).to_dict()}


@friends_bp.delete("/requests/<uuid:request_id>")
@login_required
def cancel_request(request_id):
    svc.cancel_request(_me(), request_id)
    return {"ok": True}


# --- um amigo ---


@friends_bp.get("/<uuid:friend_user_id>/expenses")
@login_required
def friend_expenses(friend_user_id):
    return {"shared_expenses": [e.to_dict() for e in svc.friend_expenses(_me(), friend_user_id)]}


@friends_bp.get("/<uuid:friend_user_id>/history")
@login_required
def friend_history(friend_user_id):
    return {"history": svc.friend_history(_me(), friend_user_id)}


@friends_bp.get("/<uuid:friend_user_id>/balance")
@login_required
def friend_balance(friend_user_id):
    svc.require_friend(_me(), friend_user_id)
    return compute_friend_total_balance(_me(), friend_user_id)


@friends_bp.get("/<uuid:friend_user_id>/accounts")
@login_required
def friend_accounts(friend_user_id):
    return {"accounts": [a.to_dict() for a in svc.friend_accounts(_me(), friend_user_id)]}


@friends_bp.patch("/<uuid:friend_user_id>/prefs")
@login_required
def update_friend_prefs(friend_user_id):
    svc.update_prefs(_me(), friend_user_id, _body())
    return {"ok": True}


@friends_bp.delete("/<uuid:friend_user_id>")
@login_required
def remove_friend(friend_user_id):
    svc.remove_friend(_me(), friend_user_id)
    return {"ok": True}


@friends_bp.get("/activity")
@login_required
def activity_feed():
    return {"activity": svc.activity_feed(_me(), int(request.args.get("limit", 20)))}


# --- cobrancas ---


@friends_bp.post("/<uuid:friend_user_id>/charges")
@login_required
def create_charge(friend_user_id):
    return {"charge": charge_service.create_charge(_me(), friend_user_id, _body()).to_dict()}, 201


@friends_bp.get("/charges")
@login_required
def list_charges():
    return charge_service.list_charges(_me())


@friends_bp.post("/<uuid:friend_user_id>/snooze-reminder")
@login_required
def snooze_auto_reminder(friend_user_id):
    charge_service.snooze_auto_reminder(_me(), friend_user_id)
    return {"ok": True}


@friends_bp.post("/charges/<uuid:charge_id>/dismiss")
@login_required
def dismiss_charge(charge_id):
    charge_service.dismiss_charge(_me(), charge_id)
    return {"ok": True}


# --- pessoa sem conta e link de convite ---


@friends_bp.post("/placeholder")
@login_required
def create_placeholder():
    return {"user": svc.create_placeholder(_me(), _body()).to_dict()}, 201


@friends_bp.get("/link")
@login_required
def get_friend_link():
    return svc.ensure_friend_link(g.current_user)


@friends_bp.post("/link/regenerate")
@login_required
def regenerate_friend_link():
    return svc.ensure_friend_link(g.current_user, force=True)


@friends_bp.get("/link/<token>")
def preview_friend_link(token):
    """Publico: mostra de quem e' o convite antes de a pessoa entrar ou criar conta."""
    return {"inviter": {"name": svc.owner_of_link(token).name}}


@friends_bp.post("/link/<token>/accept")
@login_required
def accept_friend_link(token):
    return {"friend": svc.accept_friend_link(_me(), token).to_dict()}
