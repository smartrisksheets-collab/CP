# Build Log

## 2026-12-10 Phase G: brand colours and fonts (D065)
- frontend/src/index.css (new variables); 24 jsx files and utils/instruments.js (hex to var); Login.jsx, Register.jsx, Pricing.jsx (Arial); frontend/index.html (Google Fonts removed); App.css and 3 unused assets deleted
- Checks: eslint 0 errors; npm run build passed; screenshots of Login, Register and Pricing before and after in Chromium: pixels identical except the headings (font change)
- Not tested in sandbox: signed-in screens against a live backend (colour mapping is exact or a merged near-duplicate)

## 2026-12-10 User Guide rewrite and terms-read fix (D066)
- frontend/src/pages/AppPage.jsx (UserGuidePage, FaqContent); backend/api/routes/assessment.py (_check_terms_access); backend/tests/test_money_leaks.py (+1 test, fails without the fix)
- Checks: pytest 267 passed on PostgreSQL 16; eslint 0 errors; npm run build passed; guide rendered in Chromium with mocked API for a multi-service tenant and a CP-only tenant
- Module sections added after (GuideSection at module scope); rendered with all modules on and with all off
- Not tested in sandbox: live tenant settings

## 2026-12-18 User Guide redesign (D067)
- New frontend/src/pages/UserGuide.jsx (guide home, module pages, topic pages, admin page, search); frontend/src/pages/AppPage.jsx (old UserGuidePage and GuideSection removed, import added); frontend/src/index.css (guide-* classes)
- Checks: npm ci passed; eslint 0 errors (3 pre-existing warnings in untouched code); npm run build passed; home, Loans, Scoring, search and 390px mobile rendered in Chromium with mocked tenant (all modes on, admin), no console errors; GitHub CI frontend and backend green
- Pushed to dev b465455, merged to main via PR #37 (main c0b2b9a) at user's request
- Not tested in sandbox: live tenant with services, history or FI off; non-admin user on Vercel
