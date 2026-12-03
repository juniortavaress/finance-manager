"""categoria nas despesas divididas e lembrete automatico por amizade

Revision ID: e6a8c0d2f4b5
Revises: d5f7b9c1e3a4
Create Date: 2026-12-03 00:30:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'e6a8c0d2f4b5'
down_revision = 'd5f7b9c1e3a4'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('shared_expenses', sa.Column('category', sa.Text(), server_default='Outros', nullable=False))
    op.add_column('friendships', sa.Column('remind_requester', sa.Boolean(), server_default='false', nullable=False))
    op.add_column('friendships', sa.Column('remind_addressee', sa.Boolean(), server_default='false', nullable=False))


def downgrade():
    op.drop_column('friendships', 'remind_addressee')
    op.drop_column('friendships', 'remind_requester')
    op.drop_column('shared_expenses', 'category')
