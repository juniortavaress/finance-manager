"""papeis de acesso (admin / user_l1), bloqueio, ultimo acesso e registro do admin

Revision ID: c3d5e7f9a1b2
Revises: 2b19a0705c67
Create Date: 2026-12-17 12:00:00.000000

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = 'c3d5e7f9a1b2'
down_revision = '2b19a0705c67'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('users', schema=None) as batch_op:
        batch_op.add_column(sa.Column('role', sa.Text(), nullable=False, server_default='user_l1'))
        batch_op.add_column(sa.Column('blocked_at', sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(sa.Column('blocked_reason', sa.Text(), nullable=True))
        batch_op.add_column(sa.Column('last_login_at', sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(sa.Column('last_seen_at', sa.DateTime(timezone=True), nullable=True))

    op.execute("UPDATE users SET role = 'admin' WHERE is_admin")

    with op.batch_alter_table('users', schema=None) as batch_op:
        batch_op.drop_column('is_admin')

    op.create_table(
        'user_access_days',
        sa.Column('user_id', sa.UUID(), nullable=False),
        sa.Column('day', sa.Date(), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['users.id']),
        sa.PrimaryKeyConstraint('user_id', 'day'),
    )
    op.create_index('ix_user_access_days_day', 'user_access_days', ['day'])

    op.create_table(
        'admin_audit_log',
        sa.Column('actor_user_id', sa.UUID(), nullable=False),
        sa.Column('target_user_id', sa.UUID(), nullable=True),
        sa.Column('action', sa.Text(), nullable=False),
        sa.Column('details', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['actor_user_id'], ['users.id']),
        sa.ForeignKeyConstraint(['target_user_id'], ['users.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_admin_audit_log_actor_user_id', 'admin_audit_log', ['actor_user_id'])
    op.create_index('ix_admin_audit_log_target_user_id', 'admin_audit_log', ['target_user_id'])

    # Ponto de partida a partir dos dispositivos ja registrados: o dia em que
    # cada sessao comecou e o ultimo dia em que foi usada contam como acesso.
    op.execute(
        """
        INSERT INTO user_access_days (user_id, day)
        SELECT DISTINCT user_id, d FROM (
            SELECT user_id, (created_at AT TIME ZONE 'America/Sao_Paulo')::date AS d FROM auth_sessions
            UNION
            SELECT user_id, (last_used_at AT TIME ZONE 'America/Sao_Paulo')::date FROM auth_sessions WHERE last_used_at IS NOT NULL
        ) s
        ON CONFLICT DO NOTHING
        """
    )
    op.execute(
        """
        UPDATE users u SET
            last_seen_at = s.seen,
            last_login_at = s.login
        FROM (
            SELECT user_id, MAX(COALESCE(last_used_at, created_at)) AS seen, MAX(created_at) AS login
            FROM auth_sessions GROUP BY user_id
        ) s
        WHERE s.user_id = u.id
        """
    )


def downgrade():
    op.drop_index('ix_admin_audit_log_target_user_id', table_name='admin_audit_log')
    op.drop_index('ix_admin_audit_log_actor_user_id', table_name='admin_audit_log')
    op.drop_table('admin_audit_log')
    op.drop_index('ix_user_access_days_day', table_name='user_access_days')
    op.drop_table('user_access_days')

    with op.batch_alter_table('users', schema=None) as batch_op:
        batch_op.add_column(sa.Column('is_admin', sa.Boolean(), nullable=False, server_default='false'))

    op.execute("UPDATE users SET is_admin = (role = 'admin')")

    with op.batch_alter_table('users', schema=None) as batch_op:
        batch_op.drop_column('last_seen_at')
        batch_op.drop_column('last_login_at')
        batch_op.drop_column('blocked_reason')
        batch_op.drop_column('blocked_at')
        batch_op.drop_column('role')
