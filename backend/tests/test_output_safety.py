"""
Output safety (D062): user and AI text cannot break or steer the PDF report, download
filenames work for any client name, and email templates escape what users type.
"""
import asyncio

import pytest
from fastapi.responses import Response

from api.report import build_pdf
from api.routes import assessment, register
from api.scoring import compute_all_ratios
from tests.test_report import _assessment
from tests.test_scoring import STREADVEST

NASTY = ["A <b Co", "Bad </para> Co", "Alpha <Nigeria> Ltd", "Smith & Sons", "Ọlá Foods Ltd",
         'X<img src="/etc/hostname" width="5" height="5"/>', '<a href="javascript:alert(1)">click</a>']


@pytest.mark.parametrize("name", NASTY)
def test_report_builds_for_any_client_name(name):
    r = compute_all_ratios(STREADVEST)
    a = _assessment(r["ratios"], r["total_score"])
    a.client_name = name
    assert build_pdf(a)[:4] == b"%PDF"


def test_ai_text_is_shown_not_obeyed():
    r = compute_all_ratios(STREADVEST)
    a = _assessment(r["ratios"], r["total_score"])
    a.narrative = {"recommendation": 'Cover < 1.0x </para> <img src="/etc/passwd"/>',
                   "strengths": ["Margin <b"], "weaknesses": ["Debt & leases"]}
    a.figures = {**STREADVEST, "cpTerms": {"useOfProceeds": "Working <capital"}}
    pdf = build_pdf(a)
    assert pdf[:4] == b"%PDF"
    assert b"/Subtype /Image" not in pdf   # nothing embedded from a tag in the text


def test_build_pdf_leaves_the_assessment_unchanged():
    r = compute_all_ratios(STREADVEST)
    a = _assessment(r["ratios"], r["total_score"])
    a.client_name, a.narrative = "A & B", {"recommendation": "x < y"}
    build_pdf(a)
    assert a.client_name == "A & B" and a.narrative == {"recommendation": "x < y"}


@pytest.mark.parametrize("name", NASTY + [None, "", '"quoted"\r\nInjected: 1'])
def test_download_header_is_valid_for_any_name(name):
    value = assessment._content_disposition(name)
    Response(content=b"x", headers={"Content-Disposition": value})   # raises if not Latin-1
    assert "\r" not in value and "\n" not in value
    assert value.startswith('attachment; filename="SmartRisk_') and "filename*=UTF-8''" in value


def test_download_header_keeps_the_real_name():
    value = assessment._content_disposition("Ọlá Foods Ltd")
    assert 'filename="SmartRisk_Ola_Foods_Ltd.pdf"' in value
    assert "%E1%BB%8C" in value   # Ọ, percent-encoded


def test_verification_email_escapes_the_name(monkeypatch):
    sent = {}
    monkeypatch.setattr(register.resend.Emails, "send", lambda p: sent.update(p))
    asyncio.run(register._send_verification_email(
        "v@corp.com", '<a href="https://evil.example">Claim refund</a>', "tok", "SmartRisk & Co",
        "credit.smartrisksheets.com"))
    assert "evil.example\">" not in sent["html"] and "&lt;a href=" in sent["html"]
    assert "SmartRisk &amp; Co" in sent["html"]


def test_register_rejects_overlong_name():
    with pytest.raises(Exception):
        register.RegisterBody(email="a@corp.com", name="x" * 121, hostname="h")


def test_image_tag_in_a_name_embeds_nothing():
    import pathlib
    png = pathlib.Path(__file__).resolve().parents[2] / "frontend" / "public" / "Favicon.png"
    r = compute_all_ratios(STREADVEST)
    a = _assessment(r["ratios"], r["total_score"])
    a.client_name = f'X<img src="{png}" width="5" height="5"/>'
    assert b"/Subtype /Image" not in build_pdf(a)
