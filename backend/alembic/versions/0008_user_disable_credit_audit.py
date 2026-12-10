"""disable users and audit credit adjustments (D061)

users.disabled_at / disabled_by: an admin can cut any user's access at once (work emails
included); NULL means active, so every existing user stays active.
credit_transactions.reason / actor: why and by whom an admin changed a balance. Existing
rows keep NULL (no backfill: the reason was never stored before).

Revision ID: 0008_user_disable_credit_audit
Revises: 0007_instruments
Create Date: 2026-12-10

"""
from alembic import op
import sqlalchemy as sa

revision: str = "0008_user_disable_credit_audit"
down_revision: str | None = "0007_instruments"
branch_labels: str | tuple[str, ...] | None = None
depends_on: str | tuple[str, ...] | None = None


def upgrade() -> None:
    op.add_column("users", sa.Column("disabled_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("users", sa.Column("disabled_by", sa.Text(), nullable=True))
    op.add_column("credit_transactions", sa.Column("reason", sa.Text(), nullable=True))
    op.add_column("credit_transactions", sa.Column("actor", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("credit_transactions", "actor")
    op.drop_column("credit_transactions", "reason")
    op.drop_column("users", "disabled_by")
    op.drop_column("users", "disabled_at")
