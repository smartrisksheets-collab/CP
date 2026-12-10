BEGIN;

-- Running upgrade 0008_user_disable_credit_audit -> 0009_ledger_types_credit_expiry

UPDATE credit_transactions SET transaction_type = 'free' WHERE pack = 'free' AND transaction_type = 'purchase';

UPDATE credit_transactions SET transaction_type = 'adjustment' WHERE pack = 'manual' AND transaction_type = 'purchase';

UPDATE users SET credits_expire_at = now() + interval '365 days' WHERE credits > 0 AND credits_expire_at IS NULL;

UPDATE alembic_version SET version_num='0009_ledger_types_credit_expiry' WHERE alembic_version.version_num = '0008_user_disable_credit_audit';

COMMIT;

