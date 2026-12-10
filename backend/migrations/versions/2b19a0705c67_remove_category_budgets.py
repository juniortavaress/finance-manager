"""remove a meta das categorias (coluna budget_amount e tabela budgets)

Revision ID: 2b19a0705c67
Revises: a8c0e2f4b6d7
Create Date: 2026-12-09 18:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = '2b19a0705c67'
down_revision = 'a8c0e2f4b6d7'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('budgets', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_budgets_user_id'))
        batch_op.drop_index(batch_op.f('ix_budgets_category_id'))
    op.drop_table('budgets')

    with op.batch_alter_table('categories', schema=None) as batch_op:
        batch_op.drop_column('budget_amount')


def downgrade():
    with op.batch_alter_table('categories', schema=None) as batch_op:
        batch_op.add_column(sa.Column('budget_amount', sa.Numeric(14, 2), nullable=True))

    op.create_table(
        'budgets',
        sa.Column('user_id', sa.UUID(), nullable=False),
        sa.Column('category_id', sa.UUID(), nullable=False),
        sa.Column('month', sa.Date(), nullable=False),
        sa.Column('limit_amount', sa.Numeric(precision=14, scale=2), nullable=False),
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['category_id'], ['categories.id']),
        sa.ForeignKeyConstraint(['user_id'], ['users.id']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('user_id', 'category_id', 'month', name='uq_budget_user_cat_month'),
    )
    with op.batch_alter_table('budgets', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_budgets_category_id'), ['category_id'], unique=False)
        batch_op.create_index(batch_op.f('ix_budgets_user_id'), ['user_id'], unique=False)
