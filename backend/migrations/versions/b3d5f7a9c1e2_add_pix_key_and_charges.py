"""chave Pix do usuario e cobrancas entre amigos

Revision ID: b3d5f7a9c1e2
Revises: a7c4e1f9b2d6
Create Date: 2026-12-03 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision = 'b3d5f7a9c1e2'
down_revision = 'a7c4e1f9b2d6'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('users', sa.Column('pix_key_type', sa.Text(), nullable=True))
    op.add_column('users', sa.Column('pix_key', sa.Text(), nullable=True))
    op.create_table(
        'charges',
        sa.Column('id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('creditor_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('debtor_id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('amount', sa.Numeric(14, 2), nullable=False),
        sa.Column('message', sa.Text(), nullable=False),
        sa.Column('channel', sa.Text(), nullable=False),
        sa.Column('remind_at', sa.Date(), nullable=True),
        sa.Column('debtor_dismissed', sa.Boolean(), server_default='false', nullable=False),
        sa.Column('creditor_dismissed', sa.Boolean(), server_default='false', nullable=False),
        sa.ForeignKeyConstraint(['creditor_id'], ['users.id']),
        sa.ForeignKeyConstraint(['debtor_id'], ['users.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_charges_creditor_id'), 'charges', ['creditor_id'])
    op.create_index(op.f('ix_charges_debtor_id'), 'charges', ['debtor_id'])


def downgrade():
    op.drop_index(op.f('ix_charges_debtor_id'), table_name='charges')
    op.drop_index(op.f('ix_charges_creditor_id'), table_name='charges')
    op.drop_table('charges')
    op.drop_column('users', 'pix_key')
    op.drop_column('users', 'pix_key_type')
