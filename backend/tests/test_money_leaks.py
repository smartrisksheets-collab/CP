"""
Credits and payments (D059): runs without a draft are charged, a paid draft runs once,
AI term reads need credits, screen resets delete only drafts, payments credit only the payer.
AI and Paystack calls are replaced by fixed answers.

Needs a migrated PostgreSQL database (see test_allowlist.py). Skipped when TEST_DATABASE_URL is unset.
"""
import asyncio
import hashlib
import hmac
import json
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
from api.routes import assessment, auth, payments  # noqa: E402
from tests.test_history_api import _run, _sql  # noqa: E402
from tests.test_scoring import STREADVEST  # noqa: E402

HOST, HOST_B = "money.test", "money-b.test"
USER, OTHER = "analyst@corp.com", "other@corp.com"
PDF = ("statement.pdf", b"%PDF-1.4 test", "application/pdf")
SECRET = "sk_test_money"


@pytest.fixture()
def c(monkeypatch):
    engine = create_async_engine(TEST_DB, poolclass=NullPool)
    session = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)

    async def _db():
        async with session() as s:
            yield s

    state = {"narrative_fails": False}

    async def fake_figures(blocks):
        return dict(STREADVEST)

    async def fake_narrative(figures, ratios, info):
        if state["narrative_fails"]:
            raise RuntimeError("Claude took too long to respond.")
        return {"recommendation": "ok"}

    async def fake_cp(blocks):
        return {"tenor": "270 days"}

    main.app.dependency_overrides[deps.get_db] = _db
    monkeypatch.setattr(assessment, "extract_figures", fake_figures)
    monkeypatch.setattr(assessment, "generate_narrative", fake_narrative)
    monkeypatch.setattr(assessment, "extract_cp_terms", fake_cp)
    monkeypatch.setattr(payments, "PAYSTACK_SECRET_KEY", SECRET)
    deps.limiter.enabled = False

    _run(_sql("TRUNCATE issuer_periods, issuers, email_allowlist, registrations, otps, credit_transactions, "
              "assessments, users, tenants RESTART IDENTITY CASCADE"))
    ids = {}
    for host in (HOST, HOST_B):
        ids[host] = _run(_sql(
            "INSERT INTO tenants (hostname, client_name, primary_color, primary_hover, accent_color, accent_hover, "
            "accent_rgb, allowed_emails, allowed_domains, session_ttl) "
            "VALUES (:h, :h, '', '', '', '', '', '{}', '{}', 3600) RETURNING id", h=host))[0][0]
    for email, host, credits in ((USER, HOST, 2), (OTHER, HOST, 0), (USER, HOST_B, 0)):
        _run(_sql("INSERT INTO users (email, tenant_id, role, plan, credits, verified) "
                  "VALUES (:e, :t, 'user', 'free', :c, true)", e=email, t=ids[host], c=credits))

    with TestClient(main.app, raise_server_exceptions=False) as client:
        client.ids, client.state = ids, state
        yield client
    main.app.dependency_overrides.clear()
    deps.limiter.enabled = True
    _run(engine.dispose())


def _auth(c, email=USER, host=HOST):
    return {"Authorization": f"Bearer {auth._create_jwt(email, c.ids[host], 3600)}"}


def _credits(c, email=USER, host=HOST):
    return _run(_sql("SELECT credits FROM users WHERE email = :e AND tenant_id = :t", e=email, t=c.ids[host]))[0][0]


def _debits():
    return _run(_sql("SELECT assessment_id, status FROM credit_transactions "
                     "WHERE transaction_type = 'usage' ORDER BY id"))


def _status(aid):
    return _run(_sql("SELECT status, deleted_at IS NOT NULL FROM assessments WHERE id = :i", i=aid))[0]


def _run_body(draft_id=None):
    return {"figures": dict(STREADVEST), "clientInfo": {"clientName": "Example Plc"}, "draftId": draft_id}


def _extract(c, **extra):
    return c.post("/assessment/extract", files=[("financial_pdf", PDF)], data={"client_name": "Example Plc"},
                  headers=_auth(c), **extra)


# ── /run ──────────────────────────────────────────────────────
def test_run_without_draft_costs_a_credit_and_links_the_debit(c):
    r = c.post("/assessment/run", json=_run_body(), headers=_auth(c))
    assert r.status_code == 200
    assert _credits(c) == 1
    assert _debits() == [(r.json()["assessmentId"], "success")]


def test_run_without_draft_needs_a_credit(c):
    r = c.post("/assessment/run", json=_run_body(), headers=_auth(c, OTHER))
    assert r.status_code == 402
    assert _run(_sql("SELECT count(*) FROM assessments"))[0][0] == 0


def test_failed_run_without_draft_refunds(c):
    c.state["narrative_fails"] = True
    r = c.post("/assessment/run", json=_run_body(), headers=_auth(c))
    assert r.status_code == 502
    assert _credits(c) == 2
    assert _debits() == [(None, "refunded")]


def test_draft_is_paid_once_and_runs_once(c):
    draft_id = _extract(c).json()["draftId"]
    assert _credits(c) == 1
    assert _debits() == [(draft_id, "success")]
    first = c.post("/assessment/run", json=_run_body(draft_id), headers=_auth(c))
    again = c.post("/assessment/run", json=_run_body(draft_id), headers=_auth(c))
    assert first.status_code == again.status_code == 200
    assert first.json()["assessmentId"] == again.json()["assessmentId"] == draft_id
    assert _credits(c) == 1
    assert _status(draft_id) == ("complete", False)


def test_running_draft_is_not_run_twice(c):
    draft_id = _extract(c).json()["draftId"]
    _run(_sql("UPDATE assessments SET status = 'running', updated_at = now() WHERE id = :i", i=draft_id))
    r = c.post("/assessment/run", json=_run_body(draft_id), headers=_auth(c))
    assert r.status_code == 409
    assert _credits(c) == 1


def test_abandoned_run_claim_can_be_taken_over(c):
    draft_id = _extract(c).json()["draftId"]
    _run(_sql("UPDATE assessments SET status = 'running', updated_at = now() - interval '1 hour' WHERE id = :i",
              i=draft_id))
    assert c.post("/assessment/run", json=_run_body(draft_id), headers=_auth(c)).status_code == 200
    assert _credits(c) == 1
    assert _status(draft_id) == ("complete", False)


def test_failed_draft_run_gives_the_draft_back(c):
    draft_id = _extract(c).json()["draftId"]
    c.state["narrative_fails"] = True
    assert c.post("/assessment/run", json=_run_body(draft_id), headers=_auth(c)).status_code == 502
    assert _status(draft_id) == ("draft", False)
    assert _credits(c) == 1


def test_running_draft_is_hidden_from_past_assessments(c):
    draft_id = _extract(c).json()["draftId"]
    _run(_sql("UPDATE assessments SET status = 'running', updated_at = now() WHERE id = :i", i=draft_id))
    assert c.get("/assessment/history", headers=_auth(c)).json() == []


def test_other_users_draft_cannot_be_claimed(c):
    draft_id = _extract(c).json()["draftId"]
    _run(_sql("UPDATE users SET credits = 1 WHERE email = :e", e=OTHER))
    r = c.post("/assessment/run", json=_run_body(draft_id), headers=_auth(c, OTHER))
    assert r.status_code == 200 and r.json()["assessmentId"] != draft_id   # a new, charged run
    assert _credits(c, OTHER) == 0
    assert _status(draft_id) == ("draft", False)


# ── /extract ──────────────────────────────────────────────────
def test_extract_refunds_on_any_failure_after_the_charge(c, monkeypatch):
    async def broken(*args, **kwargs):
        raise ValueError("unexpected")
    monkeypatch.setattr(assessment, "_build_history", broken)
    monkeypatch.setattr(assessment, "_history_mode", lambda *a: asyncio.sleep(0, "shadow"))
    assert _extract(c).status_code == 500
    assert _credits(c) == 2
    assert _debits() == [(None, "refunded")]


# ── AI term reads ─────────────────────────────────────────────
def test_cp_terms_need_credits_but_cost_none(c):
    files = [("cp_terms_pdf", PDF)]
    assert c.post("/assessment/extract-cp", files=files, headers=_auth(c, OTHER)).status_code == 402
    assert c.post("/assessment/extract-cp", files=files, headers=_auth(c)).status_code == 200
    assert _credits(c) == 2


def test_last_credit_still_reads_the_terms(c):
    """The statements took the last credit; the terms step of that paid draft must still work."""
    files = [("cp_terms_pdf", PDF)]
    _run(_sql("UPDATE users SET credits = 1 WHERE email = :e AND tenant_id = :t", e=USER, t=c.ids[HOST]))
    assert _extract(c).status_code == 200
    assert _credits(c) == 0
    assert c.post("/assessment/extract-cp", files=files, headers=_auth(c)).status_code == 200
    # a stale draft, a deleted draft or another tenant's draft does not open the door
    _run(_sql("UPDATE assessments SET created_at = now() - interval '2 days', updated_at = NULL"))
    assert c.post("/assessment/extract-cp", files=files, headers=_auth(c)).status_code == 402
    _run(_sql("UPDATE assessments SET created_at = now(), deleted_at = now()"))
    assert c.post("/assessment/extract-cp", files=files, headers=_auth(c)).status_code == 402
    _run(_sql("UPDATE assessments SET deleted_at = NULL"))
    assert c.post("/assessment/extract-cp", files=files, headers=_auth(c, USER, HOST_B)).status_code == 402
    assert _credits(c) == 0


# ── Delete ────────────────────────────────────────────────────
def test_draft_only_delete_keeps_finished_assessments(c):
    aid = c.post("/assessment/run", json=_run_body(), headers=_auth(c)).json()["assessmentId"]
    assert c.delete(f"/assessment/{aid}?draft_only=true", headers=_auth(c)).status_code == 404
    assert _status(aid) == ("complete", False)
    assert c.delete(f"/assessment/{aid}", headers=_auth(c)).status_code == 200   # Past Assessments delete
    assert _status(aid) == ("complete", True)


def test_draft_only_delete_removes_a_draft(c):
    draft_id = _extract(c).json()["draftId"]
    assert c.delete(f"/assessment/{draft_id}?draft_only=true", headers=_auth(c)).status_code == 200
    assert _status(draft_id) == ("draft", True)


# ── Payments ──────────────────────────────────────────────────
def _paystack(monkeypatch, data):
    class Resp:
        status_code = 200
        def json(self):
            return {"status": True, "data": data}

    class Client:
        def __init__(self, *a, **k): pass
        async def __aenter__(self): return self
        async def __aexit__(self, *a): pass
        async def get(self, *a, **k): return Resp()

    monkeypatch.setattr(payments.httpx, "AsyncClient", Client)


def _paid(c, email=USER, host=HOST, currency="NGN"):
    return {"status": "success", "amount": 2000000, "currency": currency,
            "metadata": {"pack": "starter", "email": email, "tenant_id": c.ids[host]}}


def test_verify_credits_only_the_payer(c, monkeypatch):
    _paystack(monkeypatch, _paid(c))
    assert c.get("/payments/verify/REF1", headers=_auth(c, OTHER)).status_code == 403
    assert c.get("/payments/verify/REF1", headers=_auth(c, USER, HOST_B)).status_code == 403
    assert _credits(c, OTHER) == 0 and _credits(c, USER, HOST_B) == 0
    assert c.get("/payments/verify/REF1", headers=_auth(c)).status_code == 200
    assert _credits(c) == 7
    # Once credited, another account cannot read it either
    assert c.get("/payments/verify/REF1", headers=_auth(c, OTHER)).status_code == 403


def test_verify_rejects_wrong_currency_and_bad_reference(c, monkeypatch):
    _paystack(monkeypatch, _paid(c, currency="USD"))
    assert c.get("/payments/verify/REF2", headers=_auth(c)).status_code == 400
    assert c.get("/payments/verify/REF%3Fx%3D1", headers=_auth(c)).status_code == 400
    assert _credits(c) == 2


def _webhook(c, data):
    body = json.dumps({"event": "charge.success", "data": {"reference": "WH1", **data}}).encode()
    sig = hmac.new(SECRET.encode(), body, hashlib.sha512).hexdigest()
    return c.post("/payments/webhook", content=body, headers={"x-paystack-signature": sig})


def test_webhook_credits_once(c):
    assert _webhook(c, _paid(c)).status_code == 200
    assert _webhook(c, _paid(c)).status_code == 200
    assert _credits(c) == 7


def test_webhook_for_unknown_user_records_nothing(c):
    assert _webhook(c, _paid(c, email="nobody@corp.com")).status_code == 200
    assert _run(_sql("SELECT count(*) FROM credit_transactions"))[0][0] == 0


def test_webhook_error_asks_paystack_to_retry(c, monkeypatch):
    async def broken(*a, **k):
        raise ConnectionError("database down")
    monkeypatch.setattr(payments, "_add_credits", broken)
    assert _webhook(c, _paid(c)).status_code == 500
