# Session Archive

Older session summaries moved here from state files.

## migration_state.md
### 2026-10-25
- P1: Alembic (async env.py, hand written 0001_baseline, raw SQL copy, greenlet pin). Sandbox PostgreSQL 16: upgrade, downgrade -1, upgrade passed; schema identical to create_all.
- P2: removed create_all from backend/main.py and backend/seed.py; seed.py exits with a clear message if migrations have not run. Added compose project name. Sandbox: seed before migrate exits cleanly, migrate then seed twice (idempotent, 3 tenants), app starts in development and production and serves /tenant/localhost.

## build.md
### 2026-10-25 P1 Alembic baseline
- New: backend/alembic.ini, backend/alembic/env.py, backend/alembic/script.py.mako, backend/alembic/versions/0001_baseline.py, backend/alembic/sql/0001_baseline.sql
- Changed: backend/requirements.txt (greenlet==3.1.1)
- Decisions: D001 to D004

### 2026-10-25 P2 Cutover
- Changed: backend/main.py, backend/seed.py (create_all removed), backend/docker-compose.yml (project name)
- New: build.md, decision.md, migration_state.md, session_archive.md (P1 copies were created but not committed)
- Decisions: D005, D006

### 2026-10-26 P3 Supabase
- Changed: backend/api/db.py (DB_POOL_SIZE, DB_MAX_OVERFLOW)
- Removed: p2-cutover.patch (committed to repo root by mistake)
- Decisions: D007, D008

### 2026-10-26 P3 RLS
- New: backend/alembic/versions/0002_enable_rls.py, backend/alembic/sql/0002_enable_rls.sql
- Decisions: D009, D010

### 2026-10-26 P4 Switch
- New Render web service on dev with Supabase session pooler; env PYTHON_VERSION=3.11.9, exact ALLOWED_ORIGINS
- No code changes
- Decisions: D011, D012

### 2026-10-26 AI model upgrade and cleanups
- Changed: backend/api/claude.py, backend/requirements.txt (anthropic==0.125.0), backend/main.py
- Removed: backend/render.yaml
- Decisions: D013 to D015

### 2026-10-26 Scoring fixes
- Changed: backend/api/scoring.py, backend/api/report.py, backend/api/claude.py (prompt, narrative DSCR), frontend/src/components/steps/Scores.jsx, ReviewData.jsx, frontend/src/pages/AppPage.jsx
- Checks: Veritasi figures give ICR 1.89x (4 pts), DSCR 0.44x (0 pts); edge cases (no debt, negative cost, missing cost, negative EBITDA, string values) pass; npm run build passes; no new lint issues (18 pre-existing); app starts
- Decisions: D016 to D018

### 2026-10-27 FAM scoring fixes (p7, p8, p9)
- p7 (spec P1): Current and Cash ratios, Liquidity Ratios group, CURRENT RATIO in PDF header, tradePayables and current liabilities split, /assessment/preview, RatioTable.jsx, backend/tests
- p8 (spec P2): band tables, items 4 and 6 to 9, labels 13 and 14, model_version (backend/alembic/versions/0003_model_version.py, backend/alembic/sql/0003_model_version.sql), backend/scripts/backtest_models.py
- p9: MODEL_VERSION v2.0, User Guide points, "12-ratio" wording
- Checks: fresh dev checkout, git apply, import, pytest 35 passed, PostgreSQL 16 upgrade / downgrade / upgrade with backfill, npm run build, eslint clean on touched files (repo 57 to 44 problems)
- Decisions: D019 to D023

### 2026-10-31 Upload hardening and error messages (p11 to p14)
- p11: photos (up to 20 per slot) and scanned PDFs accepted; new backend/api/documents.py and frontend/src/utils/documentInput.js; files checked before the credit is charged; failed extraction refunds and marks the debit refunded; financial check reads 100 pages (was 15); client timeouts 600s / 330s; backend/tests/test_documents.py
- p12: errorMessage() in frontend/src/api/client.js used by every screen (offline, timeout, unreachable, 429, 413, 422, 502 to 504, 500); OfflineBanner.jsx; backend/main.py middleware keeps CORS headers on unhandled 500s; backend/tests/test_errors.py; Scores out-of-credit message fixed
- p13: keyword matching ignores spacing and apostrophes (UNA 2025 statements were rejected over double spaces)
- p14: keyword and client-name checks only warn; NFKC normalisation for ligatures
- Checks: fresh dev checkout with p11 to p14, pytest 51 passed, import, npm run build, eslint clean on touched files, headless Chromium tests (scanned, mixed, locked, damaged PDFs, rotated photos, offline banner), UNA PDF passes
- Not tested in sandbox: real AI extraction of scans and photos, refund against Supabase
- Decisions: D024 to D029

### 2026-11-02 Admin test-email allowlist (p16, p16b, p16c)
- p16: email_allowlist table (backend/alembic/versions/0004_email_allowlist.py, backend/alembic/sql/0004_email_allowlist.sql); backend/api/allowlist.py (domain lists moved from register.py, normalize_email, is_revoked); routes GET/POST /admin/allowlist and POST /admin/allowlist/revoke; register and verify-email allow listed personal emails; revoked users get 401 on API calls and 403 on request-otp and verify-otp; /auth/me returns role (fixes admin menu and /admin vanishing after refresh); AuthContext keeps the session on network errors; Admindashboard uses the api client, confirm dialogs, retry, Test emails tab, CSS variables; access code no longer printed in request_otp log; admin emails stripped, credit amount 0 rejected
- p16b: frontend/vite.config.js lets a browser refresh on /admin load the app instead of a backend 404 (local dev only)
- p16c: revoked badge in Users tab, revoked users cannot be made admin, tab counts all entries
- Checks: fresh dev checkout, git apply, import, PostgreSQL 16 upgrade / downgrade -1 / upgrade, schema matches models.py, pytest 63 passed (12 allowlist tests), npm run build, eslint clean on touched files (repo 20 errors, all pre-existing); Vite refresh on /admin returns the app
- User tested locally: add, register, revoke, restore
- Not tested in sandbox: Resend emails; Supabase SQL (user runs backend/alembic/sql/0004_email_allowlist.sql)
- Decisions: D030 to D032

### 2026-11-09 Session expiry and inactivity logout (p17, p17b)
- p17: frontend only. New frontend/src/hooks/useIdleLogout.js (used by AuthContext) signs out after 60 minutes without input (VITE_IDLE_TIMEOUT_MINUTES overrides), timer shared across tabs via localStorage sr_last_active, running requests count as activity, other tabs follow a sign-out; frontend/src/api/client.js adds endSession, isTokenExpired (JWT exp, 30s leeway), pending request count, 401 signs out only when the request carried a token; AuthContext clears stale sessions on load; Login.jsx shows idle, expired or ended notice (.sr-session-notice in index.css)
- p17b: Pricing.jsx and Paymentcallback.jsx use getPacks, initializePayment, verifyPayment from client.js instead of raw axios
- Checks: fresh dev checkout, git apply, npm ci, npm run build, npm run lint 23 problems before and after (all pre-existing), headless Chromium with mocked API and fake clock (idle and expired on load, 401 without reload loop, activity keeps session, 61 min idle signs out, pending request keeps session, cross-tab follow, manual sign-out without notice, notice shown once, payment verify success and 401)
- Not tested in sandbox: real backend, OTP login and Paystack; tenant session_ttl values in Supabase unknown
- Decisions: D033 to D035

### 2026-11-12 Issuer history, Phase 1 shadow mode (p18)
- New: backend/api/history.py (merge, year selection, trend, A/B/C adjustment, confidence, interim early warning), backend/api/issuer_store.py, backend/alembic/versions/0005_issuer_history.py, backend/alembic/sql/0005_issuer_history.sql, backend/tests/test_history.py (43), backend/tests/test_history_api.py (7), frontend/src/components/HistoryEditor.jsx, HistoryPanel.jsx, frontend/src/utils/history.js
- Changed: backend/api/models.py (Issuer, IssuerPeriod, assessments.rc_number and history, tenants.history_mode), backend/api/claude.py (PERIODS_PROMPT, history block in the narrative prompt), backend/api/routes/assessment.py (/extract history slots and rc_number, /preview and /run history, GET /assessment/issuer/{rc}), backend/api/routes/tenant.py (historyMode), backend/api/report.py (header line, two tiles, section, footer), backend/seed.py (localhost tenant shadow), backend/tests/test_documents.py and test_report.py; frontend Upload.jsx (RC number, stored-history notice, three history slots), ReviewData.jsx, Scores.jsx (history panel, analyst comment), Result.jsx, AppPage.jsx, api/client.js
- Checks: PostgreSQL 16 upgrade / downgrade -1 / upgrade; pytest 117 passed (63 before, plus 54 new or changed); sample PDFs rendered and inspected (history with interim, two years, one year, no history); npm run build; npm run lint 23 problems before and after (all pre-existing); headless Chromium against the real API with stubbed AI calls: upload with RC number and history slots, Review Data columns and restatement warning, Scores panel, comment required, Result panel, PDF download, periods stored
- Not tested in sandbox: real AI extraction with PERIODS_PROMPT on real statements, Supabase SQL, Render deploy
- Decisions: D036 to D044

### 2026-11-12 History memory limits for the 512MB instance (p18b)
- Changed: backend/api/routes/assessment.py (HISTORY_MAX_TOTAL_MB 30, HISTORY_AI_CONCURRENCY 2), backend/tests/test_history_api.py (+2), frontend Upload.jsx note
- Checks: pytest 119 passed; memory measured for 4 x 5MB, 4 x 10MB and 4 x 20MB uploads
- Decision: D045
- Added backend/set_history_mode.py (switch history per tenant from the Render Shell; tested --list, on, off, bad mode, unknown host)

### 2026-11-12 PDF only and two audited statements (p19)
- Changed: backend/api/documents.py (one PDF per slot), backend/api/claude.py and routes/assessment.py (wording), backend/tests/test_documents.py; frontend utils/documentInput.js (PDF only, photo code removed), Upload.jsx (older-statement box removed, labels), CPTerms.jsx
- Checks: pytest 120 passed; npm run build; npm run lint 23 before and after; Chromium: every file input accepts .pdf only, single file, a JPG shows the PDF-only error, two statement boxes plus interim
- Decision: D046

### 2026-11-12 Exact band labels and benchmarks (p20)
- Changed: backend/api/scoring.py (labels and benchmarks only), backend/api/history.py (N/A for missing inputs), backend/tests/test_scoring.py (+label and benchmark checks), backend/tests/test_history.py, frontend AppPage.jsx (DSCR best practice text)
- Checks: pytest 124 passed; band probe test fails on the old labels and passes on the new; PDF rendered and inspected; npm run build; lint 23 unchanged
- Decision: D047

### 2026-11-12 Model v2.1, Acid-Test above 1.0x (p21)
- Changed: backend/api/scoring.py (_V21, MODEL_VERSION v2.1), backend/tests/test_scoring.py (+6), backend/scripts/backtest_models.py (default v2.0 vs v2.1), frontend AppPage.jsx (best practice > 1.0x)
- Checks: pytest 132 passed; build; lint 23 unchanged
- Decision: D048

### 2026-11-12 Score table columns, colours and model version (p22)
- Changed: frontend RatioTable.jsx, Scores.jsx, Result.jsx, index.css
- Checks: npm run build; lint 23 unchanged; Chromium screenshot of Scores (Benchmark, Result, Band, Score; green/amber/red; "Scoring model v2.1")
- Decision: D049

### 2026-11-12 Sector, FI ratios and peer medians (p23)
- Added: backend/api/fi.py, backend/api/benchmarks.py, backend/scripts/load_benchmarks.py, backend/set_fi_mode.py, backend/data/peer_data_fy2025_banks.csv, migration 0006_fi_peers (+ SQL file), backend/tests/test_fi.py (19), backend/tests/test_fi_api.py (11); frontend utils/fi.js, components/FiEditor.jsx, components/FiPanel.jsx
- Changed: backend/api/models.py, claude.py (FI_PROMPT), routes/assessment.py, routes/tenant.py, report.py (FI section), seed.py (localhost fi_mode shadow), tests/test_documents.py; frontend Upload.jsx (Sector field), ReviewData.jsx, Scores.jsx, Result.jsx
- Checks: pytest 162 passed; alembic upgrade/downgrade/upgrade on PostgreSQL 16; PDF rendered and inspected; npm run build; lint unchanged (only pre-existing errors); Chromium: Upload one row with Sector, Review Data FI figures, Scores FI panel with peer medians (local medians marked verified for the check only)
- Decision: D050

### 2026-11-12 Sector check and suggested sector (p24)
- Changed: backend/api/claude.py (principalActivity, suggestedSector, clean_sector_hint), backend/api/fi.py (looks_like_lender, status not_lender), backend/tests/test_fi.py (+3); frontend utils/fi.js, components/FiEditor.jsx
- Checks: pytest 165 passed; npm run build; Chromium: Review Data shows the suggestion and the not-a-lender warning, "Use Agriculture" switches the sector and hides the FI figures
- Decision: D051

### 2026-11-12 Bonds, loans and general reviews (p25)
- Added: backend/api/instruments.py, backend/set_instrument_mode.py, migration 0007_instruments (+ SQL file), backend/tests/test_instruments.py (9), backend/tests/test_instruments_api.py (6); frontend utils/instruments.js, components/steps/InstrumentTerms.jsx
- Changed: backend/api/claude.py (BOND_TERMS_PROMPT, narrative instrument block and rules), routes/assessment.py (/extract instrument, /extract-terms, /run), routes/tenant.py, models.py, report.py (title, instrument line, terms sections, disclaimer), seed.py, tests/test_documents.py; frontend Upload.jsx (instrument picker, terms step routing), App.jsx, AppPage.jsx (subtitle, FAQ), Login.jsx, Register.jsx, Onboarding.jsx, Pricing.jsx, api/client.js
- Checks: pytest 180 passed; alembic up/down/up on PostgreSQL 16; bond PDF rendered and inspected; npm run build; lint 23 unchanged; Chromium: Upload picker, bond terms step, "Corporate Credit Assessment" subtitle
- Decision: D052

### 2026-11-13 Service chooser and a process per service (p26)
- Added: backend/api/repayment.py, backend/api/health.py, backend/tests/test_repayment.py (11), backend/tests/test_health.py (3); frontend components/ServiceChooser.jsx (chooser, band, chip), components/ServicePanels.jsx (repayment check, health report), components/steps/LoanRequest.jsx
- Changed: backend/api/routes/assessment.py (repayment and health on /preview, /run, detail; instrument on history), report.py (repayment section, health header and verdict, loan header, disclaimer), claude.py (health block and overall view for reviews), instruments.py (repayment lines and rule for loans), tests/test_instruments.py (+4), tests/test_instruments_api.py (+1); frontend AppPage.jsx (chooser home, per-service stepper and band), Upload.jsx (loan request first, no picker, entity labels), Scores.jsx, Result.jsx, Dashboard.jsx, ReportPreview.jsx, Login.jsx, Register.jsx, utils/instruments.js
- Checks: pytest 199 passed; npm run build; lint unchanged; Chromium end to end on a local tenant with instruments on: loan (request, statements, review, repayment check, result), general review (health report) and commercial paper; loan and review PDFs rendered and inspected
- Decision: D053

### 2026-11-14 Loan service ready for every client (p27)
- Changed: backend/api/repayment.py (interest_check, currency note), instruments.py (currency term), routes/assessment.py (/extract keeps a loan's terms with the draft), report.py (interest warning highlighted, naira sign in notes), tests/test_repayment.py (+3), tests/test_instruments_api.py (+1); frontend components/steps/LoanRequest.jsx (currency and exchange rate), steps/Upload.jsx (sends terms with the statements), components/ServicePanels.jsx (interest warning), utils/instruments.js
- Checks: pytest 203 passed; npm run build; lint unchanged; Chromium: US dollar loan end to end; Streadvest PDF shows the interest warning (N85m reported vs N384m implied, cover 4.76x at the stated rates)
- Decision: D054

### 2026-11-15 Loan service: companies only (p28)
- Changed: frontend utils/instruments.js (service audience line), components/ServiceChooser.jsx, components/steps/LoanRequest.jsx
- Checks: npm run build; lint clean on changed files; Chromium screenshots of the loan card and facility request page
- Decision: D055

### 2026-11-15 Change service button (p29)
- Changed: frontend components/ServiceChooser.jsx (ServiceBand button)
- Checks: npm run build; lint clean; Chromium screenshots on desktop, hover and a 390px phone
- Decision: D056

### 2026-11-15 Last credit fix (p30)
- Changed: backend/api/routes/assessment.py (/run credit check), tests/test_instruments_api.py (+1); frontend pages/AppPage.jsx (out-of-credits pop-up)
- Checks: pytest 204 passed (the new test failed with 402 before the fix); npm run build
- Decision: D057

### 2026-12-07 In-browser PDF compression
- Changed: frontend utils/pdfCompress.js (new), utils/documentInput.js (prepareDocument compresses, doc.source and doc.note), components/steps/Upload.jsx (progress label, note on the upload card, checks on doc.source), components/steps/CPTerms.jsx (checks on doc.source)
- Checks: npm ci; npm run build; eslint clean on changed files; Chromium test: 52.9MB 10-page scan to 5.5MB in 8s, reopened by PDF.js, pypdf and poppler; second pass used at a 2MB cap; error returned at 0.5MB; damaged file message
- Decision: D058

### 2026-12-10 Phase A: credit and payment leaks (D059)
- backend/api/routes/assessment.py: no-draft runs charged and refunded on failure, draft claim (running) with 409 on a second run, debit linked to its draft at /extract, refund on any failure after the charge, credit gate on extract-cp and extract-terms, DELETE draft_only, history excludes running rows
- backend/api/routes/payments.py: verify bound to payer, tenant and NGN, reference format check, webhook retries on errors and stores nothing for unknown payers, logging instead of print
- frontend/src/api/client.js deleteDraft; frontend/src/pages/AppPage.jsx screen resets delete only drafts, Change service keeps the paid draft
- Tests: new backend/tests/test_money_leaks.py (18), test_documents.py adjusted; pytest 222 passed on PostgreSQL 16; npm run build passed; eslint shows no new errors in touched files (13 existing remain)
- Not tested in sandbox: real Paystack verify and webhook, real Claude calls

### 2026-12-10 Phase B: abuse limits (D060)
- backend/api/deps.py client_ip; backend/api/routes/admin.py GET /admin/client-ip; backend/main.py BodySizeLimit; backend/api/documents.py capped read; backend/api/routes/auth.py per-email code limit; backend/api/routes/register.py resend throttle; logging and generic errors in auth, register, claude.py, assessment.py report; unused imports removed in touched files
- backend/requirements.txt: fastapi 0.166.0, starlette 1.10.0, python-multipart 0.0.34, passlib removed
- Tests: new backend/tests/test_abuse_limits.py (8); pytest 230 passed on PostgreSQL 16 with a fresh venv; uvicorn starts, /health 200, oversized request 413; pip-audit now flags only python-jose, ecdsa, python-dotenv, weasyprint (Phase F)
- Not tested in sandbox: Render's real X-Forwarded-For chain (check GET /admin/client-ip after deploy), Render body limits

### 2026-12-10 Phase C: access control (D061)
- Migration 0008_user_disable_credit_audit (backend/alembic/versions and backend/alembic/sql); backend/api/models.py; backend/api/deps.py disabled check; backend/api/routes/auth.py; backend/api/routes/admin.py disable/enable, audited adjustments; backend/seed.py local-only guard
- frontend/src/api/client.js adminSetDisabled; frontend/src/pages/Admindashboard.jsx disabled badge, Disable/Enable buttons
- Tests: new backend/tests/test_access_control.py (6); pytest 236 passed on PostgreSQL 16; alembic upgrade head, downgrade -1, upgrade head passed; schema matches models (0 diffs); npm run build passed, eslint clean on touched files
- Not tested in sandbox: Supabase itself (Render pre-deploy runs alembic upgrade head)

### 2026-12-10 Phase D: email and report output (D062)
- backend/api/report.py (_SafeAssessment, one unused variable removed); backend/api/routes/assessment.py (_content_disposition); backend/api/routes/register.py and auth.py (escaped templates, name and company length limits)
- Tests: new backend/tests/test_output_safety.py (24; 5 fail without the fix); pytest 259 passed on PostgreSQL 16
- Not tested in sandbox: real Resend delivery

### 2026-12-10 Phase E: ledger and credit integrity (D063)
- New backend/api/credits.py; migration 0009_ledger_types_credit_expiry (versions + sql); assessment.py, quota.py, payments.py, admin.py, register.py, issuer_store.py
- Tests: new backend/tests/test_ledger.py (8); pytest 266 passed on PostgreSQL 16; alembic upgrade, downgrade -1, upgrade with sample rows checked before and after; schema matches models (0 diffs)
- Not tested in sandbox: Supabase data (Render pre-deploy applies 0009)

### 2026-12-10 Phase F: hardening and hygiene (D064)
- backend: deps.py, routes/auth.py, payments.py, tenant.py, requirements.txt (PyJWT, weasyprint out, pins), new tests/conftest.py
- frontend: package-lock.json, vercel.json, LegalModal.jsx, Onboarding.jsx, AuthContext.jsx, TenantContext.jsx, AppPage.jsx, Pricing.jsx; steps/Extraction.jsx deleted
- New .github/workflows/ci.yml
- Tests: pytest 266 passed on PostgreSQL 16; pip-audit clean; npm audit 0; eslint 0 errors; npm run build passed
- Not tested in sandbox: Vercel headers on the live site, the CI run on GitHub, Paystack popup under the new headers
