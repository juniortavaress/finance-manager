import gzip
import os

from flask import Flask, g, request
from flask_cors import CORS
from werkzeug.middleware.proxy_fix import ProxyFix

from app.core.extensions import db, migrate
from app.core.errors import register_error_handlers
from app.core.session_cookie import apply_session_cookie


def _is_debug():
    return os.environ.get("FLASK_DEBUG") == "1"


def _jwt_secret():
    secret = os.environ.get("JWT_SECRET")
    if secret:
        return secret
    if _is_debug():
        return "dev-secret"
    raise RuntimeError("JWT_SECRET não definido")


def _cors_origins():
    origins = [o.strip() for o in os.environ.get("CORS_ORIGINS", "").split(",") if o.strip()]
    if origins or not _is_debug():
        return origins
    return ["http://localhost:5173"]


def create_app():
    app = Flask(__name__)
    # Atras do proxy do Render: o IP real vem no X-Forwarded-For. Confia so no ultimo salto
    # (o que o proxy acrescentou); o que o cliente mandou antes disso e ignorado.
    proxies = int(os.environ.get("TRUSTED_PROXIES", "1"))
    if proxies:
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=proxies, x_proto=proxies)

    app.config["SQLALCHEMY_DATABASE_URI"] = os.environ["DATABASE_URL"]
    app.config["SQLALCHEMY_ENGINE_OPTIONS"] = {
        "pool_pre_ping": True,
        "pool_size": 8,
        "max_overflow": 8,
        "connect_args": {"prepare_threshold": None},
    }
    app.config["JWT_SECRET"] = _jwt_secret()
    # Nenhum corpo de requisicao passa disso (a maior e a foto de perfil, ate 1 MB).
    app.config["MAX_CONTENT_LENGTH"] = 2 * 1024 * 1024
    app.config["JWT_EXPIRES_MINUTES"] = int(os.environ.get("JWT_EXPIRES_MINUTES", "43200"))

    db.init_app(app)
    migrate.init_app(app, db)

    # max_age: o navegador guarda o preflight (OPTIONS) por 2h em vez de fazer
    # uma ida extra ao servidor antes de CADA chamada da API.
    CORS(app, origins=_cors_origins(), max_age=7200, expose_headers=["X-Refreshed-Token"])

    @app.after_request
    def _send_refreshed_token(response):
        token = g.pop("refreshed_token", None)
        if token:
            response.headers["X-Refreshed-Token"] = token
        return response

    app.after_request(apply_session_cookie)

    @app.after_request
    def add_security_headers(response):
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        response.headers.setdefault("Cache-Control", "no-store")
        if not _is_debug():
            response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
        return response

    @app.after_request
    def compress_json(response):
        # gzip nas respostas JSON (o /investments/summary passa de 50 KB):
        # 5-8x menos bytes, o que pesa no celular/rede movel.
        if (
            response.status_code < 200
            or response.status_code >= 300
            or response.direct_passthrough
            or "Content-Encoding" in response.headers
            or response.mimetype != "application/json"
            or "gzip" not in request.headers.get("Accept-Encoding", "")
        ):
            return response
        data = response.get_data()
        if len(data) < 1024:
            return response
        response.set_data(gzip.compress(data, compresslevel=5))
        response.headers["Content-Encoding"] = "gzip"
        response.headers["Content-Length"] = str(len(response.get_data()))
        response.headers.add("Vary", "Accept-Encoding")
        return response

    register_error_handlers(app)

    from app.routes.auth.auth import auth_bp
    from app.routes.accounts.banks import banks_bp
    from app.routes.accounts.accounts import accounts_bp
    from app.routes.accounts.categories import categories_bp
    from app.routes.accounts.transactions import transactions_bp
    from app.routes.accounts.recurring import recurring_bp
    from app.routes.accounts.installments import installments_bp
    from app.routes.accounts.credit_cards import credit_cards_bp
    from app.routes.investments import investments_bp
    from app.routes.investments.dividends import dividends_bp
    from app.routes.market.market_data import market_data_bp
    from app.routes.reports.dashboard import dashboard_bp
    from app.routes.reports.dashboard_insights import dashboard_insights_bp
    from app.routes.reports.reports import reports_bp
    from app.routes.market.quotes import quotes_bp
    from app.routes.friends.friends import friends_bp
    from app.routes.friends.groups import groups_bp
    from app.routes.friends.shared_expenses import shared_expenses_bp
    from app.routes.friends.settlements import settlements_bp
    from app.routes.accounts.export import export_bp
    from app.routes.auth.admin import admin_bp

    app.register_blueprint(auth_bp, url_prefix="/api/auth")
    app.register_blueprint(banks_bp, url_prefix="/api/banks")
    app.register_blueprint(accounts_bp, url_prefix="/api/accounts")
    app.register_blueprint(categories_bp, url_prefix="/api/categories")
    app.register_blueprint(transactions_bp, url_prefix="/api/transactions")
    app.register_blueprint(recurring_bp, url_prefix="/api/recurring")
    app.register_blueprint(installments_bp, url_prefix="/api/installments")
    app.register_blueprint(credit_cards_bp, url_prefix="/api/credit-cards")
    app.register_blueprint(investments_bp, url_prefix="/api/investments")
    app.register_blueprint(dividends_bp, url_prefix="/api/dividends")
    app.register_blueprint(market_data_bp, url_prefix="/api")
    app.register_blueprint(dashboard_bp, url_prefix="/api/dashboard")
    app.register_blueprint(dashboard_insights_bp, url_prefix="/api/dashboard/insights")
    app.register_blueprint(reports_bp, url_prefix="/api/reports")
    app.register_blueprint(quotes_bp, url_prefix="/api/quotes")
    app.register_blueprint(friends_bp, url_prefix="/api/friends")
    app.register_blueprint(groups_bp, url_prefix="/api/groups")
    app.register_blueprint(shared_expenses_bp, url_prefix="/api/shared-expenses")
    app.register_blueprint(settlements_bp, url_prefix="/api/settlements")
    app.register_blueprint(export_bp, url_prefix="/api/export")
    app.register_blueprint(admin_bp, url_prefix="/api/admin")

    @app.get("/api/health")
    def health():
        return {"status": "ok"}

    from app.services.investments.fixed_income_service import warm_up_holidays_cache

    warm_up_holidays_cache()

    return app
