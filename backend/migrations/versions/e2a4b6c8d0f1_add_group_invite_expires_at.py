"""link de convite do grupo expira: coluna invite_expires_at

Revision ID: e2a4b6c8d0f1
Revises: d1f3a5c7e9b2
Create Date: 2026-12-17 11:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = 'e2a4b6c8d0f1'
down_revision = 'd1f3a5c7e9b2'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('groups', sa.Column('invite_expires_at', sa.DateTime(timezone=True), nullable=True))
    # Links ja enviados continuam valendo por mais 7 dias a partir de agora.
    op.execute("UPDATE groups SET invite_expires_at = now() + interval '7 days' WHERE invite_token IS NOT NULL")


def downgrade():
    op.drop_column('groups', 'invite_expires_at')
