"""Testes rodam num banco proprio (cofre_test), nunca no banco de desenvolvimento.

Os testes leem DATABASE_URL na importacao, entao ele e' trocado aqui, antes de qualquer teste ser importado.
O banco e' criado na primeira vez e recebe as migrations a cada rodada.
"""
import os

import pytest
from sqlalchemy import create_engine, text

TEST_DATABASE_URL = os.environ.get(
    "TEST_DATABASE_URL", "postgresql+psycopg://postgres:postgres@localhost:5432/cofre_test")
os.environ["DATABASE_URL"] = TEST_DATABASE_URL
os.environ.setdefault("SECRET_KEY", "test-secret")
os.environ.setdefault("FLASK_DEBUG", "1")

MIGRATIONS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "migrations")


def _create_database_if_missing():
    base, name = TEST_DATABASE_URL.rsplit("/", 1)
    engine = create_engine(f"{base}/postgres", isolation_level="AUTOCOMMIT")
    with engine.connect() as conn:
        if not conn.execute(text("SELECT 1 FROM pg_database WHERE datname = :n"), {"n": name}).scalar():
            conn.execute(text(f'CREATE DATABASE "{name}"'))
    engine.dispose()


@pytest.fixture(scope="session", autouse=True)
def schema():
    from flask_migrate import upgrade

    from app import create_app
    from app.core.extensions import db

    _create_database_if_missing()
    app = create_app()
    with app.app_context():
        upgrade(directory=MIGRATIONS)
        db.engine.dispose()
