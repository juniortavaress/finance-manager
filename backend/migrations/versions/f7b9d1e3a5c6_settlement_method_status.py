"""forma de pagamento e confirmacao nos acertos

Revision ID: f7b9d1e3a5c6
Revises: e6a8c0d2f4b5
Create Date: 2026-12-03 01:00:00.000000

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = 'f7b9d1e3a5c6'
down_revision = 'e6a8c0d2f4b5'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('settlements', sa.Column('method', sa.Text(), nullable=True))
    op.add_column('settlements', sa.Column('status', sa.Text(), server_default='confirmed', nullable=False))
    op.add_column('settlements', sa.Column('created_by_id', postgresql.UUID(as_uuid=True), nullable=True))
    op.create_foreign_key('fk_settlements_created_by', 'settlements', 'users', ['created_by_id'], ['id'])


def downgrade():
    op.drop_constraint('fk_settlements_created_by', 'settlements', type_='foreignkey')
    op.drop_column('settlements', 'created_by_id')
    op.drop_column('settlements', 'status')
    op.drop_column('settlements', 'method')
