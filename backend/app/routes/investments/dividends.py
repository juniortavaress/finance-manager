"""Rotas de proventos (/api/dividends). A regra fica em services/investments/dividend_service."""

from flask import Blueprint, current_app, g, request

from app.core.auth_decorator import login_required
from app.services.investments import dividend_service as svc

dividends_bp = Blueprint("dividends", __name__)


def _body():
    return request.get_json(silent=True) or {}


def _me():
    return g.current_user.id


def _sync_in_background():
    """As leituras disparam a geracao dos recorrentes vencidos sem esperar por ela."""
    svc.sync_schedules_async(current_app._get_current_object(), _me())


def _with_asset(item, asset):
    return {**item.to_dict(), "asset": asset.to_dict()}


@dividends_bp.get("/schedules")
@login_required
def list_schedules():
    _sync_in_background()
    return {"dividend_schedules": svc.list_schedules(_me())}


@dividends_bp.post("/schedules")
@login_required
def create_schedule():
    schedule = svc.create_schedule(_me(), _body())
    return {"dividend_schedule": _with_asset(schedule, schedule.asset)}, 201


@dividends_bp.patch("/schedules/<uuid:schedule_id>")
@login_required
def update_schedule(schedule_id):
    schedule = svc.update_schedule(_me(), schedule_id, _body())
    return {"dividend_schedule": _with_asset(schedule, schedule.asset)}


@dividends_bp.delete("/schedules/<uuid:schedule_id>")
@login_required
def delete_schedule(schedule_id):
    svc.delete_schedule(_me(), schedule_id)
    return {"ok": True}


@dividends_bp.get("/summary")
@login_required
def dividends_summary():
    _sync_in_background()
    return svc.dividends_summary(_me(), request.args.get("bank_id"))


@dividends_bp.get("/")
@login_required
def list_dividends():
    _sync_in_background()
    return svc.list_dividends(_me(), request.args)


@dividends_bp.post("/")
@login_required
def create_dividend():
    dividend = svc.create_dividend(_me(), _body())
    return {"dividend": _with_asset(dividend, dividend.asset)}, 201


@dividends_bp.patch("/<uuid:dividend_id>")
@login_required
def update_dividend(dividend_id):
    dividend = svc.update_dividend(_me(), dividend_id, _body())
    return {"dividend": _with_asset(dividend, dividend.asset)}


@dividends_bp.delete("/<uuid:dividend_id>")
@login_required
def delete_dividend(dividend_id):
    svc.delete_dividend(_me(), dividend_id)
    return {"ok": True}
