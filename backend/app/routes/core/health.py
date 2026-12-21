"""Health check da API: o ping de uptime chama para saber se o backend esta no ar."""
from flask import Blueprint

health_bp = Blueprint("health", __name__)


@health_bp.get("/health")
def health():
    # Nao toca no banco: barato e responde mesmo com o banco fora.
    return {"status": "ok"}, 200, {"Cache-Control": "no-store"}
