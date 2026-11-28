"""add extraordinario value to dividend_kind_history enum

Revision ID: a7c4e1f9b2d6
Revises: d1f3b5a7c9e4
Create Date: 2026-11-28 00:00:00.000000

"""
from alembic import op


# revision identifiers, used by Alembic.
revision = 'a7c4e1f9b2d6'
down_revision = 'd1f3b5a7c9e4'
branch_labels = None
depends_on = None


def upgrade():
    # So' o historico: um provento extraordinario nao se repete, entao nao
    # existe como recorrente.
    op.execute("ALTER TYPE dividend_kind_history ADD VALUE IF NOT EXISTS 'extraordinario'")


def downgrade():
    # PostgreSQL nao suporta remover valor de enum diretamente.
    pass
