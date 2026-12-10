# Build Log

## 2026-12-10 Phase D: email and report output (D062)
- backend/api/report.py (_SafeAssessment, one unused variable removed); backend/api/routes/assessment.py (_content_disposition); backend/api/routes/register.py and auth.py (escaped templates, name and company length limits)
- Tests: new backend/tests/test_output_safety.py (24; 5 fail without the fix); pytest 259 passed on PostgreSQL 16
- Not tested in sandbox: real Resend delivery

## 2026-12-10 Phase E: ledger and credit integrity (D063)
- New backend/api/credits.py; migration 0009_ledger_types_credit_expiry (versions + sql); assessment.py, quota.py, payments.py, admin.py, register.py, issuer_store.py
- Tests: new backend/tests/test_ledger.py (8); pytest 266 passed on PostgreSQL 16; alembic upgrade, downgrade -1, upgrade with sample rows checked before and after; schema matches models (0 diffs)
- Not tested in sandbox: Supabase data (Render pre-deploy applies 0009)

## 2026-12-10 Phase F: hardening and hygiene (D064)
- backend: deps.py, routes/auth.py, payments.py, tenant.py, requirements.txt (PyJWT, weasyprint out, pins), new tests/conftest.py
- frontend: package-lock.json, vercel.json, LegalModal.jsx, Onboarding.jsx, AuthContext.jsx, TenantContext.jsx, AppPage.jsx, Pricing.jsx; steps/Extraction.jsx deleted
- New .github/workflows/ci.yml
- Tests: pytest 266 passed on PostgreSQL 16; pip-audit clean; npm audit 0; eslint 0 errors; npm run build passed
- Not tested in sandbox: Vercel headers on the live site, the CI run on GitHub, Paystack popup under the new headers
