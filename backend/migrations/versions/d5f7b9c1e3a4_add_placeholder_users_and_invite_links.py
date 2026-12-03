"""pessoas sem conta, link de amizade e link de convite de grupo

Revision ID: d5f7b9c1e3a4
Revises: c4e6a8b0d2f3
Create Date: 2026-12-03 00:20:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'd5f7b9c1e3a4'
down_revision = 'c4e6a8b0d2f3'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('users', sa.Column('is_placeholder', sa.Boolean(), server_default='false', nullable=False))
    op.add_column('users', sa.Column('phone', sa.Text(), nullable=True))
    op.add_column('users', sa.Column('friend_link_token', sa.Text(), nullable=True))
    op.add_column('users', sa.Column('friend_link_expires_at', sa.DateTime(timezone=True), nullable=True))
    op.create_unique_constraint('uq_users_friend_link_token', 'users', ['friend_link_token'])
    op.add_column('groups', sa.Column('invite_token', sa.Text(), nullable=True))
    op.add_column('groups', sa.Column('invite_enabled', sa.Boolean(), server_default='false', nullable=False))
    op.create_unique_constraint('uq_groups_invite_token', 'groups', ['invite_token'])


def downgrade():
    op.drop_constraint('uq_groups_invite_token', 'groups', type_='unique')
    op.drop_column('groups', 'invite_enabled')
    op.drop_column('groups', 'invite_token')
    op.drop_constraint('uq_users_friend_link_token', 'users', type_='unique')
    op.drop_column('users', 'friend_link_expires_at')
    op.drop_column('users', 'friend_link_token')
    op.drop_column('users', 'phone')
    op.drop_column('users', 'is_placeholder')
