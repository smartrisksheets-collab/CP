"""
Abuse limits (D060): client IP from the proxy chain, per-email limits on sign-in codes and
verification emails, request size cap, uploads read only up to their limit.

API tests need a migrated PostgreSQL database (see test_allowlist.py); they are skipped when
TEST_DATABASE_URL is unset. The IP and size tests run without a database.
"""
import asyncio
import os
from types import SimpleNamespace

import pytest

TEST_DB = os.getenv("TEST_DATABASE_URL")
needs_db = pytest.mark.skipif(not TEST_DB, reason="TEST_DATABASE_URL not set")

os.environ.setdefault("JWT_SECRET", "test-secret")
os.environ.setdefault("DATABASE_URL", TEST_DB or "postgresql+asyncpg://test:test@localhost/test")

from fastapi import HTTPException  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession  # noqa: E402
from sqlalchemy.pool import NullPool  # noqa: E402

import main  # noqa: E402
from api import deps, documents  # noqa: E402
from api.routes import auth, register  # noqa: E402
from tests.test_history_api import _run, _sql  # noqa: E402

HOST = "limits.test"
USER = "analyst@corp.com"


# ── Client IP ─────────────────────────────────────────────────
def _req(xff=None, peer="10.0.0.1", **headers):
    h = {k.replace("_", "-"): v for k, v in headers.items()}
    if xff is not None:
        h["X-Forwarded-For"] = xff
    lower = {k.lower(): v for k, v in h.items()}
    return SimpleNamespace(headers=SimpleNamespace(get=lambda k, d=None: lower.get(k.lower(), d)),
                           client=SimpleNamespace(host=peer))


def test_spoofed_first_entry_is_ignored(monkeypatch):
    monkeypatch.setattr(deps, "CLIENT_IP_HEADER", "")
    monkeypatch.setattr(deps, "TRUSTED_PROXY_HOPS", 2)
    assert deps.client_ip(_req("6.6.6.6, 41.58.1.2, 10.1.1.1")) == "41.58.1.2"
    assert deps.client_ip(_req("41.58.1.2, 10.1.1.1")) == "41.58.1.2"


def test_short_chain_and_no_header(monkeypatch):
    monkeypatch.setattr(deps, "CLIENT_IP_HEADER", "")
    monkeypatch.setattr(deps, "TRUSTED_PROXY_HOPS", 2)
    assert deps.client_ip(_req("41.58.1.2")) == "41.58.1.2"
    assert deps.client_ip(_req(None, peer="127.0.0.1")) == "127.0.0.1"


def test_configured_header_wins(monkeypatch):
    monkeypatch.setattr(deps, "CLIENT_IP_HEADER", "CF-Connecting-IP")
    assert deps.client_ip(_req("6.6.6.6, 1.1.1.1", CF_Connecting_IP="41.58.1.2")) == "41.58.1.2"
    monkeypatch.setattr(deps, "TRUSTED_PROXY_HOPS", 1)
    assert deps.client_ip(_req("6.6.6.6, 1.1.1.1")) == "1.1.1.1"   # header missing: falls back


# ── Request size cap ──────────────────────────────────────────
def test_oversized_request_is_refused_before_the_route(monkeypatch):
    monkeypatch.setattr(main, "MAX_REQUEST_MB", 1)
    app = main.BodySizeLimit(main.app, max_bytes=1024)
    with TestClient(app, raise_server_exceptions=False) as c:
        r = c.post("/payments/webhook", content=b"x" * 2048)
        assert r.status_code == 413

        def chunks():   # no Content-Length: counted while streaming
            for _ in range(4):
                yield b"x" * 512
        r = c.post("/payments/webhook", content=chunks())
        assert r.status_code == 413
        assert c.get("/health").status_code == 200


# ── Upload read cap ───────────────────────────────────────────
class _Upload:
    filename = "big.pdf"

    def __init__(self, data):
        self.data, self.asked = data, None

    async def read(self, size=-1):
        self.asked = size
        return self.data if size < 0 else self.data[:size]


def test_upload_is_read_only_up_to_the_limit(monkeypatch):
    monkeypatch.setattr(documents, "MAX_DOCUMENT_MB", 0.001)   # about 1KB
    big = _Upload(b"%PDF" + b"x" * 5000)
    with pytest.raises(HTTPException) as exc:
        asyncio.run(documents.read_document([big], "Financial statement"))
    assert exc.value.status_code == 413
    assert big.asked == int(0.001 * 1024 * 1024) + 1


# ── Per-email limits ──────────────────────────────────────────
@pytest.fixture()
def c(monkeypatch):
    engine = create_async_engine(TEST_DB, poolclass=NullPool)
    session = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)

    async def _db():
        async with session() as s:
            yield s

    sent = []

    async def _email(*args, **kwargs):
        sent.append(args[0])

    main.app.dependency_overrides[deps.get_db] = _db
    monkeypatch.setattr(register, "_send_verification_email", _email)
    monkeypatch.setattr(auth, "_send_otp_email", _email)
    deps.limiter.enabled = False
    _run(_sql("TRUNCATE issuer_periods, issuers, email_allowlist, registrations, otps, credit_transactions, "
              "assessments, users, tenants RESTART IDENTITY CASCADE"))
    tid = _run(_sql(
        "INSERT INTO tenants (hostname, client_name, primary_color, primary_hover, accent_color, accent_hover, "
        "accent_rgb, allowed_emails, allowed_domains, session_ttl) "
        "VALUES (:h, :h, '', '', '', '', '', '{}', '{}', 3600) RETURNING id", h=HOST))[0][0]
    _run(_sql("INSERT INTO users (email, tenant_id, role, plan, credits, verified) "
              "VALUES (:e, :t, 'admin', 'free', 0, true)", e=USER, t=tid))
    with TestClient(main.app) as client:
        client.sent, client.tid = sent, tid
        yield client
    main.app.dependency_overrides.clear()
    deps.limiter.enabled = True
    _run(engine.dispose())


@needs_db
def test_sign_in_codes_are_limited_per_email(c):
    body = {"email": USER, "hostname": HOST}
    codes = [c.post("/auth/request-otp", json=body).status_code for _ in range(4)]
    assert codes == [200, 200, 200, 429]
    _run(_sql("UPDATE otps SET created_at = now() - interval '20 minutes'"))
    assert c.post("/auth/request-otp", json=body).status_code == 200


@needs_db
def test_verification_email_not_resent_within_minutes(c):
    body = {"email": "new@corp.com", "name": "New", "hostname": HOST}
    assert c.post("/auth/register", json=body).status_code == 200
    assert c.post("/auth/register", json=body).status_code == 200
    assert c.sent == ["new@corp.com"]
    _run(_sql("UPDATE registrations SET token_expires_at = token_expires_at - interval '10 minutes'"))
    assert c.post("/auth/register", json=body).status_code == 200
    assert len(c.sent) == 2


@needs_db
def test_client_ip_check_is_admin_only(c):
    ok = c.get("/admin/client-ip", headers={
        "Authorization": f"Bearer {auth._create_jwt(USER, c.tid, 3600)}", "X-Forwarded-For": "6.6.6.6, 41.58.1.2"})
    assert ok.status_code == 200 and ok.json()["xForwardedFor"] == "6.6.6.6, 41.58.1.2"
    assert c.get("/admin/client-ip").status_code == 401
