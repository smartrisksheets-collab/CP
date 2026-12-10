"""
Credit ledger and expiry (D063): transaction types, expiry 12 months after the last top-up,
verification link used once, deleted assessments out of issuer history, admin counts.

Needs a migrated PostgreSQL database (see test_allowlist.py). Skipped when TEST_DATABASE_URL is unset.
"""
import os

import pytest

TEST_DB = os.getenv("TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(not TEST_DB, reason="TEST_DATABASE_URL not set")

os.environ.setdefault("JWT_SECRET", "test-secret")
os.environ.setdefault("DATABASE_URL", TEST_DB or "postgresql+asyncpg://test:test@localhost/test")

from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession  # noqa: E402
from sqlalchemy.pool import NullPool  # noqa: E402

import main  # noqa: E402
from api import deps, issuer_store  # noqa: E402
from api.routes import assessment, auth, register  # noqa: E402
from tests.test_history_api import _run, _sql  # noqa: E402
from tests.test_scoring import STREADVEST  # noqa: E402

HOST = "ledger.test"
USER, ADMIN, SUPER = "analyst@corp.com", "admin@corp.com", "super@corp.com"


@pytest.fixture()
def c(monkeypatch):
    engine = create_async_engine(TEST_DB, poolclass=NullPool)
    session = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)

    async def _db():
        async with session() as s:
            yield s

    async def _none(*a, **k):
        return None

    async def fake_narrative(*a):
        return {"recommendation": "ok"}

    main.app.dependency_overrides[deps.get_db] = _db
    monkeypatch.setattr(register, "_send_verification_email", _none)
    monkeypatch.setattr(assessment, "generate_narrative", fake_narrative)
    deps.limiter.enabled = False
    _run(_sql("TRUNCATE issuer_periods, issuers, email_allowlist, registrations, otps, credit_transactions, "
              "assessments, users, tenants RESTART IDENTITY CASCADE"))
    tid = _run(_sql(
        "INSERT INTO tenants (hostname, client_name, primary_color, primary_hover, accent_color, accent_hover, "
        "accent_rgb, allowed_emails, allowed_domains, session_ttl) "
        "VALUES (:h, :h, '', '', '', '', '', '{}', '{}', 3600) RETURNING id", h=HOST))[0][0]
    for email, role in ((USER, "user"), (ADMIN, "admin"), (SUPER, "superadmin")):
        _run(_sql("INSERT INTO users (email, tenant_id, role, plan, credits, verified) "
                  "VALUES (:e, :t, :r, 'free', 3, true)", e=email, t=tid, r=role))
    with TestClient(main.app) as client:
        client.tid = tid
        yield client
    main.app.dependency_overrides.clear()
    deps.limiter.enabled = True
    _run(engine.dispose())


def _h(c, email=USER):
    return {"Authorization": f"Bearer {auth._create_jwt(email, c.tid, 3600)}"}


def _user(email=USER):
    return _run(_sql("SELECT credits, credits_expire_at IS NOT NULL FROM users WHERE email = :e", e=email))[0]


# ── Expiry ────────────────────────────────────────────────────
def test_expired_balance_is_zeroed_once_and_logged(c):
    _run(_sql("UPDATE users SET credits_expire_at = now() - interval '1 day' WHERE email = :e", e=USER))
    q = c.get("/quota/status", headers=_h(c)).json()
    assert q["credits"] == 0 and q["allowed"] is False
    c.get("/quota/status", headers=_h(c))
    rows = _run(_sql("SELECT credits_added, transaction_type FROM credit_transactions"))
    assert rows == [(-3, "expiry")]
    r = c.post("/assessment/run", json={"figures": dict(STREADVEST), "clientInfo": {}}, headers=_h(c))
    assert r.status_code == 402


def test_top_up_moves_the_expiry_forward(c):
    _run(_sql("UPDATE users SET credits_expire_at = now() + interval '2 days' WHERE email = :e", e=USER))
    assert c.post("/admin/users/credits", json={"email": USER, "amount": 2, "reason": "Top up"},
                  headers=_h(c, ADMIN)).status_code == 200
    days = _run(_sql("SELECT extract(day FROM credits_expire_at - now()) FROM users WHERE email = :e", e=USER))[0][0]
    assert days >= 364


def test_unexpired_balance_is_untouched(c):
    _run(_sql("UPDATE users SET credits_expire_at = now() + interval '30 days' WHERE email = :e", e=USER))
    assert c.get("/quota/status", headers=_h(c)).json()["credits"] == 3


# ── Free credits ──────────────────────────────────────────────
def _register_and_verify(c, email):
    c.post("/auth/register", json={"email": email, "name": "New", "hostname": HOST})
    token = _run(_sql("SELECT verification_token FROM registrations WHERE email = :e", e=email))[0][0]
    return token, c.post("/auth/verify-email", json={"token": token})


def test_free_grant_is_typed_and_sets_expiry(c):
    _, r = _register_and_verify(c, "new@corp.com")
    assert r.status_code == 200
    assert _user("new@corp.com") == (2, True)
    assert _run(_sql("SELECT pack, transaction_type, credits_added FROM credit_transactions")) == [("free", "free", 2)]


def test_verification_link_works_once(c):
    token, first = _register_and_verify(c, "new@corp.com")
    again = c.post("/auth/verify-email", json={"token": token})
    assert first.status_code == 200 and again.status_code == 400
    assert _run(_sql("SELECT count(*) FROM credit_transactions"))[0][0] == 1


# ── Admin counts ──────────────────────────────────────────────
def test_admin_counts_only_finished_assessments(c):
    for status, deleted in (("complete", False), ("complete", True), ("draft", False), ("running", False)):
        _run(_sql("INSERT INTO assessments (user_email, tenant_id, status, deleted_at, max_score) "
                  f"VALUES (:e, :t, :s, {'now()' if deleted else 'NULL'}, 56)", e=USER, t=c.tid, s=status))
    assert c.get("/admin/stats", headers=_h(c, ADMIN)).json()["totalAssessments"] == 1
    assert len(c.get("/admin/assessments", headers=_h(c, ADMIN)).json()) == 1
    assert c.get(f"/admin/users/{USER}", headers=_h(c, ADMIN)).json()["assessmentCount"] == 1
    assert c.get("/admin/assessments?offset=-5&limit=-1", headers=_h(c, ADMIN)).status_code == 200
    assert c.get("/assessment/history?page=0&page_size=0", headers=_h(c)).status_code == 200


# ── Issuer history ────────────────────────────────────────────
def test_deleted_assessment_no_longer_feeds_issuer_history(c):
    import asyncio
    kept = _run(_sql("INSERT INTO assessments (user_email, tenant_id, status, max_score) "
                     "VALUES (:e, :t, 'complete', 56) RETURNING id", e=USER, t=c.tid))[0][0]
    gone = _run(_sql("INSERT INTO assessments (user_email, tenant_id, status, max_score, deleted_at) "
                     "VALUES (:e, :t, 'complete', 56, now()) RETURNING id", e=USER, t=c.tid))[0][0]
    iid = _run(_sql("INSERT INTO issuers (tenant_id, rc_number) VALUES (:t, '123') RETURNING id", t=c.tid))[0][0]
    from datetime import date
    for end, aid in ((date(2024, 12, 31), kept), (date(2023, 12, 31), gone), (date(2022, 12, 31), None)):
        _run(_sql("INSERT INTO issuer_periods (tenant_id, issuer_id, period_end, period_months, figures, "
                  "doc_period_end, source, assessment_id) VALUES (:t, :i, :p, 12, '{}', :p, 'upload', :a)",
                  t=c.tid, i=iid, p=end, a=aid))
    engine = create_async_engine(TEST_DB, poolclass=NullPool)

    async def load():
        async with async_sessionmaker(bind=engine, class_=AsyncSession)() as s:
            return await issuer_store.load_periods(s, c.tid, "RC123")
    _, periods = asyncio.run(load())
    asyncio.run(engine.dispose())
    assert [p["periodEnd"] for p in periods] == ["2024-12-31", "2022-12-31"]
