"""Rotas de transacoes (/api/transactions). A regra fica em services/accounts/transaction_service."""

from flask import Blueprint, g, request

from app.core.auth_decorator import login_required
from app.services.accounts import transaction_service as svc

transactions_bp = Blueprint("transactions", __name__)


def _body():
    return request.get_json(silent=True) or {}


@transactions_bp.get("/")
@login_required
def list_transactions():
    return svc.list_transactions(g.current_user.id, request.args)


@transactions_bp.post("/")
@login_required
def create_transaction():
    tx, plan = svc.create_transaction(g.current_user.id, _body())
    if plan is not None:
        return {"transaction": tx.to_dict(), "installment_plan": plan.to_dict()}, 201
    return {"transaction": tx.to_dict()}, 201


@transactions_bp.post("/transfer")
@login_required
def create_transfer():
    tx_out, tx_in = svc.create_transfer(g.current_user.id, _body())
    return {"transaction_out": tx_out.to_dict(), "transaction_in": tx_in.to_dict()}, 201


@transactions_bp.patch("/transfer/<uuid:transaction_id>")
@login_required
def update_transfer(transaction_id):
    tx_out, tx_in = svc.update_transfer(g.current_user.id, transaction_id, _body())
    return {"transaction_out": tx_out.to_dict(), "transaction_in": tx_in.to_dict()}


@transactions_bp.patch("/<uuid:transaction_id>")
@login_required
def update_transaction(transaction_id):
    return {"transaction": svc.update_transaction(g.current_user.id, transaction_id, _body()).to_dict()}


@transactions_bp.delete("/<uuid:transaction_id>")
@login_required
def delete_transaction(transaction_id):
    svc.delete_transaction(g.current_user.id, transaction_id)
    return {"ok": True}
