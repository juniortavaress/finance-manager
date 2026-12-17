"""Rotas de investimentos (/api/investments), divididas por assunto em assets, operations e summary."""

from flask import Blueprint

investments_bp = Blueprint("investments", __name__)

from app.routes.investments import assets, operations, summary  # noqa: E402,F401  (registram as rotas)
