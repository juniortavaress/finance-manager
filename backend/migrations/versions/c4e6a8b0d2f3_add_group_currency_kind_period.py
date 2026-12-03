"""moeda, tipo e periodo do grupo

Revision ID: c4e6a8b0d2f3
Revises: b3d5f7a9c1e2
Create Date: 2026-12-03 00:10:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'c4e6a8b0d2f3'
down_revision = 'b3d5f7a9c1e2'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('groups', sa.Column('currency', sa.Text(), server_default='BRL', nullable=False))
    op.add_column('groups', sa.Column('kind', sa.Text(), nullable=True))
    op.add_column('groups', sa.Column('period_start', sa.Date(), nullable=True))
    op.add_column('groups', sa.Column('period_end', sa.Date(), nullable=True))


def downgrade():
    op.drop_column('groups', 'period_end')
    op.drop_column('groups', 'period_start')
    op.drop_column('groups', 'kind')
    op.drop_column('groups', 'currency')
