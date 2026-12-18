"""Limite de tentativas (login, cadastro, troca de senha, exportacao) guardado no
banco, para valer igual em todos os processos do servidor. Janela fixa por chave."""

import random

from flask import request
from sqlalchemy import text

from app.core.errors import ApiError
from app.core.extensions import db

# Conta a tentativa e devolve o total na janela, numa ida so ao banco. Roda numa
# conexao propria: a tentativa fica gravada mesmo quando a rota falha depois (senha errada).
_HIT_SQL = text(
    """
    INSERT INTO rate_limits (key, window_start, count)
    VALUES (:key, now(), 1)
    ON CONFLICT (key) DO UPDATE SET
        count = CASE WHEN rate_limits.window_start < now() - make_interval(secs => :window)
                     THEN 1 ELSE rate_limits.count + 1 END,
        window_start = CASE WHEN rate_limits.window_start < now() - make_interval(secs => :window)
                            THEN now() ELSE rate_limits.window_start END
    RETURNING count
    """
)
_PRUNE_SQL = text("DELETE FROM rate_limits WHERE window_start < now() - interval '1 day'")


def client_ip():
    """IP de quem chamou. Atras do proxy do Render o ProxyFix ja colocou o IP real em remote_addr."""
    return (request.remote_addr or "")[:64]


def hit(key, limit, window_seconds):
    """Registra uma tentativa e levanta 429 quando passa de `limit` dentro da janela."""
    with db.engine.begin() as conn:
        count = conn.execute(_HIT_SQL, {"key": key[:200], "window": window_seconds}).scalar()
        if random.random() < 0.01:
            conn.execute(_PRUNE_SQL)
    if count > limit:
        raise ApiError("Muitas tentativas. Aguarde alguns minutos e tente novamente.", 429)


def reset(key):
    with db.engine.begin() as conn:
        conn.execute(text("DELETE FROM rate_limits WHERE key = :key"), {"key": key[:200]})
