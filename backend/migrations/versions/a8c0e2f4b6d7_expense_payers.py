"""varios pagadores por despesa dividida

Revision ID: a8c0e2f4b6d7
Revises: f7b9d1e3a5c6
Create Date: 2026-12-03 02:00:00.000000

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = 'a8c0e2f4b6d7'
down_revision = 'f7b9d1e3a5c6'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'expense_payers',
        sa.Column('id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('shared_expense_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('user_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('amount', sa.Numeric(14, 2), nullable=False),
        sa.CheckConstraint('amount > 0', name='ck_expense_payer_positive'),
        sa.ForeignKeyConstraint(['shared_expense_id'], ['shared_expenses.id']),
        sa.ForeignKeyConstraint(['user_id'], ['users.id']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('shared_expense_id', 'user_id', name='uq_expense_payer'),
    )
    op.create_index('ix_expense_payers_shared_expense_id', 'expense_payers', ['shared_expense_id'])
    op.create_index('ix_expense_payers_user_id', 'expense_payers', ['user_id'])


def downgrade():
    op.drop_index('ix_expense_payers_user_id', table_name='expense_payers')
    op.drop_index('ix_expense_payers_shared_expense_id', table_name='expense_payers')
    op.drop_table('expense_payers')
