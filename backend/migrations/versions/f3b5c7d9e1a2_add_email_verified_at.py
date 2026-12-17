"""confirmacao de e-mail: users.email_verified_at e indice no hash do link de senha

Revision ID: f3b5c7d9e1a2
Revises: e2a4b6c8d0f1
Create Date: 2026-12-17 12:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = 'f3b5c7d9e1a2'
down_revision = 'e2a4b6c8d0f1'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('users', sa.Column('email_verified_at', sa.DateTime(timezone=True), nullable=True))
    # Quem ja tem conta continua entrando normalmente.
    op.execute("UPDATE users SET email_verified_at = created_at WHERE NOT is_placeholder")
    op.create_index('ix_password_reset_tokens_token_hash', 'password_reset_tokens', ['token_hash'])


def downgrade():
    op.drop_index('ix_password_reset_tokens_token_hash', table_name='password_reset_tokens')
    op.drop_column('users', 'email_verified_at')
