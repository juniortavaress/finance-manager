from app.core.extensions import db


class RateLimit(db.Model):
    """Tentativas por chave (ex.: login:ip:email) na janela atual; usada por app/rate_limit.py."""

    __tablename__ = "rate_limits"

    key = db.Column(db.Text, primary_key=True)
    window_start = db.Column(db.DateTime(timezone=True), nullable=False, index=True)
    count = db.Column(db.Integer, nullable=False)
