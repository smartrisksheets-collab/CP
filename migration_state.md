# Migration State

## Current
- Phase: Migration complete (main 741ebb6). Follow-up: AI model upgrade (D013 to D015) delivered
- Gates: P1 VERIFIED | P2 VERIFIED | P3 VERIFIED | P4 VERIFIED (dev merged to main)
- Supabase: Frankfurt (eu-central-1), session pooler aws-1-eu-central-1.pooler.supabase.com:5432
- Render: new web service in workspace Smarkrisk Pulse_v2, Frankfurt
- Head revision: 0009_ledger_types_credit_expiry (data only: ledger transaction types, credits_expire_at = now + 365 days for users holding credits; SQL backend/alembic/sql/0009_ledger_types_credit_expiry.sql; D063). Before that: 0008_user_disable_credit_audit (users.disabled_at/disabled_by, credit_transactions.reason/actor, all nullable; SQL backend/alembic/sql/0008_user_disable_credit_audit.sql; D061). Before that: 0007_instruments (adds assessments.instrument, tenants.instrument_mode default off; SQL file backend/alembic/sql/0007_instruments.sql). Before that: 0006_fi_peers (applied by the Render pre-deploy step `alembic upgrade head`; backend/alembic/sql/0006_fi_peers.sql is the same change for the Supabase editor, D010). Adds peer_benchmarks, assessments.sector, assessments.fi, tenants.fi_mode (default off)
- Target: Supabase free tier, empty start (Render DB unreachable, no data copy)
- Local DB: Docker postgres:16, compose project smartrisk-cp, host port 5433

## Next session: read order
1. backend/render.yaml
2. backend/main.py
3. backend/api/db.py

## Next task
Deploy p7 to p9 (model v2.0): run one real assessment per tenant, check rates show as percentages, Trade & Other Payables and the PDF Liquidity group; merge dev to main before 2026-11-30 (claude-sonnet-4-5 retirement).

## Last 3 sessions
### 2026-10-26
- P3: session pooler chosen over transaction pooler after sandbox test (D007); pool size from env (D008).
- P3: Supabase schema and seed done (user confirmed tables visible). Added 0002_enable_rls (D009); SQL editor workflow (D010).
### 2026-10-26 (P4)
- Render web service (Pulse_v2 workspace, Frankfurt) on dev: build failed on greenlet until PYTHON_VERSION=3.11.9 was set (D011). /tenant smoke test passed. CORS 400 on OPTIONS fixed by exact ALLOWED_ORIGINS (D012). Login works.
### 2026-10-26 (follow-up)
- Model upgrade to claude-opus-5-5 (D013), SDK 0.125.0 (D014), cleanups (D015).
- Scoring: finance cost for interest coverage (D016), true DSCR (D017), prompt fixes (D018).
### 2026-10-27
- 0003_model_version: assessments.model_version (TEXT, nullable), backfill v1.0 / v1.1 for complete rows. Sandbox PostgreSQL 16: upgrade, downgrade -1, upgrade passed; backfill checked. SQL run by the user in the Supabase editor before deploy (D010, D021).