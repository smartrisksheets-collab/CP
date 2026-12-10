# Build Log

## 2026-12-10 Phase F: hardening and hygiene (D064)
- backend: deps.py, routes/auth.py, payments.py, tenant.py, requirements.txt (PyJWT, weasyprint out, pins), new tests/conftest.py
- frontend: package-lock.json, vercel.json, LegalModal.jsx, Onboarding.jsx, AuthContext.jsx, TenantContext.jsx, AppPage.jsx, Pricing.jsx; steps/Extraction.jsx deleted
- New .github/workflows/ci.yml
- Tests: pytest 266 passed on PostgreSQL 16; pip-audit clean; npm audit 0; eslint 0 errors; npm run build passed
- Not tested in sandbox: Vercel headers on the live site, the CI run on GitHub, Paystack popup under the new headers

## 2026-12-10 Phase G: brand colours and fonts (D065)
- frontend/src/index.css (new variables); 24 jsx files and utils/instruments.js (hex to var); Login.jsx, Register.jsx, Pricing.jsx (Arial); frontend/index.html (Google Fonts removed); App.css and 3 unused assets deleted
- Checks: eslint 0 errors; npm run build passed; screenshots of Login, Register and Pricing before and after in Chromium: pixels identical except the headings (font change)
- Not tested in sandbox: signed-in screens against a live backend (colour mapping is exact or a merged near-duplicate)

## 2026-12-10 User Guide rewrite and terms-read fix (D066)
- frontend/src/pages/AppPage.jsx (UserGuidePage, FaqContent); backend/api/routes/assessment.py (_check_terms_access); backend/tests/test_money_leaks.py (+1 test, fails without the fix)
- Checks: pytest 267 passed on PostgreSQL 16; eslint 0 errors; npm run build passed; guide rendered in Chromium with mocked API for a multi-service tenant and a CP-only tenant
- Module sections added after (GuideSection at module scope); rendered with all modules on and with all off
- Not tested in sandbox: live tenant settings
