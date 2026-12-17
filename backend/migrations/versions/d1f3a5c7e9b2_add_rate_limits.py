"""tabela rate_limits: limite de tentativas compartilhado entre os processos

Revision ID: d1f3a5c7e9b2
Revises: 2b19a0705c67
Create Date: 2026-12-17 10:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = 'd1f3a5c7e9b2'
down_revision = '2b19a0705c67'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'rate_limits',
        sa.Column('key', sa.Text(), primary_key=True),
        sa.Column('window_start', sa.DateTime(timezone=True), nullable=False),
        sa.Column('count', sa.Integer(), nullable=False),
    )
    op.create_index('ix_rate_limits_window_start', 'rate_limits', ['window_start'])


def downgrade():
    op.drop_index('ix_rate_limits_window_start', table_name='rate_limits')
    op.drop_table('rate_limits')
