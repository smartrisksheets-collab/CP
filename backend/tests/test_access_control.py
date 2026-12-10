"""
Access control (D061): disabling any user, logged credit adjustments, no self-grant.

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
from api import deps  # noqa: E402
from api.routes import auth  # noqa: E402
from tests.test_history_api import _run, _sql  # noqa: E402

HOST, HOST_B = "acl.test", "acl-b.test"
ADMIN, SUPER, USER, OTHER_ADMIN = "admin@corp.com", "super@corp.com", "analyst@corp.com", "admin2@corp.com"


@pytest.fixture()
def c(monkeypatch):
    engine = create_async_engine(TEST_DB, poolclass=NullPool)
    session = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)

    async def _db():
        async with session() as s:
            yield s

    async def _no_email(*a, **k):
        return None

    main.app.dependency_overrides[deps.get_db] = _db
    monkeypatch.setattr(auth, "_send_otp_email", _no_email)
    deps.limiter.enabled = False
    _run(_sql("TRUNCATE issuer_periods, issuers, email_allowlist, registrations, otps, credit_transactions, "
              "assessments, users, tenants RESTART IDENTITY CASCADE"))
    ids = {}
    for host in (HOST, HOST_B):
        ids[host] = _run(_sql(
            "INSERT INTO tenants (hostname, client_name, primary_color, primary_hover, accent_color, accent_hover, "
            "accent_rgb, allowed_emails, allowed_domains, session_ttl) "
            "VALUES (:h, :h, '', '', '', '', '', '{}', '{}', 3600) RETURNING id", h=host))[0][0]
    for email, host, role in ((ADMIN, HOST, "admin"), (SUPER, HOST, "superadmin"), (USER, HOST, "user"),
                              (OTHER_ADMIN, HOST_B, "admin"), (USER, HOST_B, "user")):
        _run(_sql("INSERT INTO users (email, tenant_id, role, plan, credits, verified) "
                  "VALUES (:e, :t, :r, 'free', 3, true)", e=email, t=ids[host], r=role))
    with TestClient(main.app) as client:
        client.ids = ids
        yield client
    main.app.dependency_overrides.clear()
    deps.limiter.enabled = True
    _run(engine.dispose())


def _h(c, email, host=HOST):
    return {"Authorization": f"Bearer {auth._create_jwt(email, c.ids[host], 3600)}"}


def _credits(c, email, host=HOST):
    return _run(_sql("SELECT credits FROM users WHERE email = :e AND tenant_id = :t", e=email, t=c.ids[host]))[0][0]


# ── Disable / enable ──────────────────────────────────────────
def test_disabled_work_email_user_is_locked_out_at_once(c):
    assert c.get("/auth/me", headers=_h(c, USER)).status_code == 200
    assert c.post("/admin/users/disable", json={"email": USER}, headers=_h(c, ADMIN)).status_code == 200
    r = c.get("/auth/me", headers=_h(c, USER))
    assert r.status_code == 401 and "disabled" in r.json()["detail"]
    assert c.post("/auth/request-otp", json={"email": USER, "hostname": HOST}).status_code == 403
    # Same email on another tenant is untouched
    assert c.get("/auth/me", headers=_h(c, USER, HOST_B)).status_code == 200
    assert c.post("/admin/users/enable", json={"email": USER}, headers=_h(c, ADMIN)).status_code == 200
    assert c.get("/auth/me", headers=_h(c, USER)).status_code == 200


def test_disable_rules(c):
    assert c.post("/admin/users/disable", json={"email": ADMIN}, headers=_h(c, ADMIN)).status_code == 400
    assert c.post("/admin/users/disable", json={"email": SUPER}, headers=_h(c, ADMIN)).status_code == 403
    assert c.post("/admin/users/disable", json={"email": USER}, headers=_h(c, USER)).status_code == 403
    assert c.post("/admin/users/disable", json={"email": USER}, headers=_h(c, OTHER_ADMIN, HOST_B)).status_code == 200
    # tenant B's admin only touched tenant B's user
    assert c.get("/auth/me", headers=_h(c, USER)).status_code == 200
    assert c.post("/admin/users/enable", json={"email": USER}, headers=_h(c, ADMIN)).status_code == 409
    assert c.post("/admin/users/disable", json={"email": "nobody@corp.com"}, headers=_h(c, ADMIN)).status_code == 404


def test_disabled_user_cannot_finish_a_code_sent_earlier(c):
    import hashlib
    _run(_sql("INSERT INTO otps (email, tenant_id, code_hash, expires_at, used, attempts) "
              "VALUES (:e, :t, :h, now() + interval '10 minutes', false, 0)",
              e=USER, t=c.ids[HOST], h=hashlib.sha256(b"123456").hexdigest()))
    c.post("/admin/users/disable", json={"email": USER}, headers=_h(c, ADMIN))
    r = c.post("/auth/verify-otp", json={"email": USER, "hostname": HOST, "otp": "123456"})
    assert r.status_code == 403


def test_disabled_user_listed_and_cannot_be_made_admin(c):
    c.post("/admin/users/disable", json={"email": USER}, headers=_h(c, ADMIN))
    rows = {u["email"]: u for u in c.get("/admin/users", headers=_h(c, ADMIN)).json()}
    assert rows[USER]["disabled"] is True and rows[USER]["disabledBy"] == ADMIN
    assert c.post("/admin/users/role", json={"email": USER, "role": "admin"}, headers=_h(c, ADMIN)).status_code == 400


# ── Credit adjustments ────────────────────────────────────────
def _ledger():
    return _run(_sql("SELECT user_email, credits_added, transaction_type, reason, actor "
                     "FROM credit_transactions ORDER BY id"))


def test_every_adjustment_is_logged_with_actor_and_reason(c):
    add = c.post("/admin/users/credits", json={"email": USER, "amount": 5, "reason": "Onboarding"}, headers=_h(c, ADMIN))
    rem = c.post("/admin/users/credits", json={"email": USER, "amount": -2, "reason": "Correction"}, headers=_h(c, ADMIN))
    assert add.status_code == rem.status_code == 200
    assert rem.json()["newBalance"] == 6 == _credits(c, USER)
    assert _ledger() == [(USER, 5, "adjustment", "Onboarding", ADMIN), (USER, -2, "adjustment", "Correction", ADMIN)]


def test_adjustment_limits(c):
    def adj(email, amount, reason="x", who=ADMIN):
        return c.post("/admin/users/credits", json={"email": email, "amount": amount, "reason": reason},
                      headers=_h(c, who)).status_code
    assert adj(USER, 5, reason="  ") == 400
    assert adj(USER, -4) == 400                # below zero
    assert adj(USER, 1001) == 400               # over the per-change cap
    assert adj(ADMIN, 10) == 403                # admin cannot add to self
    assert adj(ADMIN, -1) == 200                # removing from self is allowed
    assert adj(SUPER, 10, who=SUPER) == 200     # superadmin may
    assert _credits(c, USER) == 3 and _credits(c, ADMIN) == 2 and _credits(c, SUPER) == 13
