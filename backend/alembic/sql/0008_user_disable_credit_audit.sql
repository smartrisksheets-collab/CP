BEGIN;

-- Running upgrade 0007_instruments -> 0008_user_disable_credit_audit

ALTER TABLE users ADD COLUMN disabled_at TIMESTAMP WITH TIME ZONE;

ALTER TABLE users ADD COLUMN disabled_by TEXT;

ALTER TABLE credit_transactions ADD COLUMN reason TEXT;

ALTER TABLE credit_transactions ADD COLUMN actor TEXT;

UPDATE alembic_version SET version_num='0008_user_disable_credit_audit' WHERE alembic_version.version_num = '0007_instruments';

COMMIT;

