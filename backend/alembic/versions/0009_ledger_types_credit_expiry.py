"""ledger transaction types and credit expiry start (D063), data only

1. credit_transactions.transaction_type: free grants and admin grants were saved with the
   column default "purchase". Set them to "free" (pack 'free') and "adjustment" (pack 'manual').
2. users.credits_expire_at was never set, so the "valid for 12 months" rule did nothing.
   Users holding credits get 365 days from this migration; users with 0 credits stay NULL
   until their next top-up.

Rollback: before this revision nothing ever wrote credits_expire_at, and admin adjustments
made after 0008 carry an actor, so downgrade can restore the earlier state exactly.

Revision ID: 0009_ledger_types_credit_expiry
Revises: 0008_user_disable_credit_audit
Create Date: 2026-12-10

"""
from alembic import op

revision: str = "0009_ledger_types_credit_expiry"
down_revision: str | None = "0008_user_disable_credit_audit"
branch_labels: str | tuple[str, ...] | None = None
depends_on: str | tuple[str, ...] | None = None


def upgrade() -> None:
    op.execute("UPDATE credit_transactions SET transaction_type = 'free' "
               "WHERE pack = 'free' AND transaction_type = 'purchase'")
    op.execute("UPDATE credit_transactions SET transaction_type = 'adjustment' "
               "WHERE pack = 'manual' AND transaction_type = 'purchase'")
    op.execute("UPDATE users SET credits_expire_at = now() + interval '365 days' "
               "WHERE credits > 0 AND credits_expire_at IS NULL")


def downgrade() -> None:
    op.execute("UPDATE users SET credits_expire_at = NULL")
    op.execute("UPDATE credit_transactions SET transaction_type = 'purchase' "
               "WHERE pack = 'manual' AND transaction_type = 'adjustment' AND actor IS NULL")
    op.execute("UPDATE credit_transactions SET transaction_type = 'purchase' "
               "WHERE pack = 'free' AND transaction_type = 'free'")
