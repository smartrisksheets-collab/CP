from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File, Form, Request
from fastapi.responses import Response
import asyncio
import json
import logging
import os
import re
import unicodedata
from urllib.parse import quote
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_, or_, update, func
from pydantic import BaseModel
from typing import Optional
from datetime import datetime, timezone, timedelta

from api.deps import get_db, get_current_user, limiter
from api.credits import expire_if_due
from api.models import CreditTransaction, User, Assessment, Tenant
from api.scoring import compute_all_ratios, normalise_rates, CUTOFF_SCORE
from api.claude import (extract_figures, extract_rating, extract_cp_terms, generate_narrative, extract_periods,
                        extract_fi, extract_bond_terms)
from api.instruments import clean_terms, instrument_of, normalise_instrument
from api.health import health_report
from api.repayment import repayment_check
from api.report import build_pdf
from api.documents import read_document
from api.history import analyse, merge_periods, needs_comment, normalise_rc, parse_period_end, periods_to_store
from api.issuer_store import load_periods, save_periods
from api.fi import FI_SECTORS, compute_fi, normalise_sector
from api.benchmarks import attach_peers, issuer_year, load_peers

router = APIRouter()
log    = logging.getLogger(__name__)

# Memory on the 512MB Render instance (D045): history documents together stay under
# HISTORY_MAX_TOTAL_MB, and at most HISTORY_AI_CONCURRENCY history reads run at once.
HISTORY_MAX_TOTAL_MB   = int(os.getenv("HISTORY_MAX_TOTAL_MB", "30"))
HISTORY_AI_CONCURRENCY = max(1, int(os.getenv("HISTORY_AI_CONCURRENCY", "2")))


# ── Schemas ───────────────────────────────────────────────────
class RunAssessmentBody(BaseModel):
    figures          : dict
    clientInfo       : dict
    extractedFigures : Optional[dict] = None
    draftId          : Optional[int]  = None


class ReportBody(BaseModel):
    assessment_id      : int
    narrative_overrides: dict = {}


class NarrativeBody(BaseModel):
    narrative: dict


class FiguresBody(BaseModel):
    figures: dict


# ── Helpers ───────────────────────────────────────────────────
async def _get_user(email: str, tenant_id: int, db: AsyncSession) -> User:
    result = await db.execute(
        select(User).where(and_(
            User.email     == email,
            User.tenant_id == tenant_id,
        ))
    )
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    return user


async def _check_quota(user: User, db: AsyncSession = None) -> None:
    if db is not None:
        await expire_if_due(db, user)   # D063: 12 months after the last top-up

    if user.credits <= 0:
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail={
                "quotaExceeded": True,
                "credits"      : user.credits,
                "plan"         : user.plan,
                "message"      : "You have 0 credits remaining. Please purchase a credit pack to continue.",
            },
        )


TERMS_DRAFT_WINDOW = timedelta(hours=24)


async def _check_terms_access(user: User, db: AsyncSession) -> None:
    """Terms reads are not charged but need credits (D059). A user whose last credit paid for
    the statements still has a fresh draft of their own, so they may finish the terms step."""
    await expire_if_due(db, user)
    if user.credits > 0:
        return
    since = datetime.now(timezone.utc) - TERMS_DRAFT_WINDOW
    draft = await db.scalar(
        select(Assessment.id).where(and_(
            Assessment.user_email == user.email,
            Assessment.tenant_id  == user.tenant_id,
            Assessment.status     == "draft",
            Assessment.deleted_at.is_(None),
            func.coalesce(Assessment.updated_at, Assessment.created_at) >= since,
        )).limit(1)
    )
    if draft is None:
        await _check_quota(user, db)   # raises the usual 402


async def _decrement_credits(user: User, db: AsyncSession, assessment_id: int = None) -> int:
    """Charge one credit and log the debit. Returns the ledger row id for a refund."""

    result = await db.execute(
        update(User)
        .where(and_(User.id == user.id, User.credits > 0,
                    or_(User.credits_expire_at.is_(None), User.credits_expire_at > func.now())))
        .values(credits=User.credits - 1)
        .returning(User.credits)
    )
    updated = result.fetchone()

    if not updated:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail={
                "quotaExceeded": True,
                "message"      : "You have 0 credits remaining. Please purchase a credit pack to continue.",
            },
        )

    # Log the debit — completes the ledger
    debit = CreditTransaction(
        user_email       = user.email,
        tenant_id        = user.tenant_id,
        pack             = user.plan,
        credits_added    = -1,
        amount_kobo      = 0,
        transaction_type = "usage",
        assessment_id    = assessment_id,
        expires_at       = datetime.now(timezone.utc),  # not meaningful for debits but non-null
    )
    db.add(debit)
    await db.flush()
    debit_id = debit.id
    await db.commit()
    return debit_id


async def _refund_credit(user_id: int, debit_id: int, db: AsyncSession) -> None:
    """Give back a credit whose extraction or run failed and mark its ledger debit refunded.
    Takes the id, not the User: after a rollback the ORM object is expired and cannot be read."""
    await db.execute(update(User).where(User.id == user_id).values(credits=User.credits + 1))
    await db.execute(
        update(CreditTransaction)
        .where(CreditTransaction.id == debit_id)
        .values(status="refunded")
    )
    await db.commit()


async def _link_debit(debit_id: int, assessment_id: int, db: AsyncSession) -> None:
    """Tie a ledger debit to the assessment it paid for (D059)."""
    await db.execute(
        update(CreditTransaction)
        .where(CreditTransaction.id == debit_id)
        .values(assessment_id=assessment_id)
    )
    await db.commit()


# A draft claimed by /run is "running"; a claim older than this is treated as abandoned
# (server restart mid-run) so the paid draft is not lost
RUN_CLAIM_MINUTES = 15


async def _claim_draft(draft_id: int, email: str, tenant_id: int, db: AsyncSession) -> bool:
    """Atomically mark the user's draft as running. False if it is missing or already running."""
    stale  = datetime.now(timezone.utc) - timedelta(minutes=RUN_CLAIM_MINUTES)
    result = await db.execute(
        update(Assessment)
        .where(and_(
            Assessment.id         == draft_id,
            Assessment.user_email == email,
            Assessment.tenant_id  == tenant_id,
            Assessment.deleted_at.is_(None),
            or_(Assessment.status == "draft",
                and_(Assessment.status == "running", Assessment.updated_at < stale)),
        ))
        .values(status="running", updated_at=datetime.now(timezone.utc))
        .returning(Assessment.id)
    )
    claimed = result.fetchone() is not None
    await db.commit()
    return claimed


async def _release_draft(draft_id: int, db: AsyncSession) -> None:
    """Put a claimed draft back after a failed run, so the user can try again without paying."""
    await db.execute(
        update(Assessment)
        .where(and_(Assessment.id == draft_id, Assessment.status == "running"))
        .values(status="draft")
    )
    await db.commit()


def _blocks_bytes(blocks: list[dict]) -> int:
    """Size of a document's files from its base64 content blocks."""
    return sum(len(b.get("source", {}).get("data", "")) * 3 // 4 for b in blocks)


async def _history_mode(tenant_id: int, db: AsyncSession) -> str:
    result = await db.execute(select(Tenant.history_mode).where(Tenant.id == tenant_id))
    return result.scalar_one_or_none() or "off"


async def _fi_mode(tenant_id: int, db: AsyncSession) -> str:
    result = await db.execute(select(Tenant.fi_mode).where(Tenant.id == tenant_id))
    return result.scalar_one_or_none() or "off"


async def _instrument_mode(tenant_id: int, db: AsyncSession) -> str:
    result = await db.execute(select(Tenant.instrument_mode).where(Tenant.id == tenant_id))
    return result.scalar_one_or_none() or "off"


def _apply_instrument(figures: dict, mode: str) -> str | None:
    """
    Settle figures["instrument"] and figures["terms"] (D052). With the tenant's instrument mode
    off, everything is commercial paper as before. Returns the code to save, None for plain CP.
    """
    if mode == "off":
        figures.pop("instrument", None)
        figures.pop("terms", None)
        return None
    code = normalise_instrument(figures.get("instrument")) or "cp"
    figures["instrument"] = code
    terms = clean_terms(code, figures.get("terms"))
    if terms:
        figures["terms"] = terms
    else:
        figures.pop("terms", None)
    return code


def _service_extras(figures: dict, ratios: list[dict], mode: str) -> dict:
    """The repayment check for a loan and the health report for a general review (D053)."""
    code = instrument_of(figures) if mode != "off" else "cp"
    return {
        "repayment": repayment_check(figures) if code == "loan" else None,
        "health"   : health_report(ratios) if code == "review" else None,
    }


async def _fi_for(figures: dict, mode: str, db: AsyncSession) -> dict | None:
    """FI ratios with verified peer medians, when the tenant has the sector feature on (D050)."""
    if mode == "off":
        return None
    fi = compute_fi(figures)
    if fi and fi.get("status") == "ok":
        fi = attach_peers(fi, await load_peers(db, fi["sector"], issuer_year(figures)))
    return fi


def _history_for(figures: dict, mode: str) -> dict | None:
    """History analysis when the tenant has history on and the figures carry history."""
    return analyse(figures) if mode != "off" else None


def _build_history(figures: dict, rc: str | None, current: list[dict], extra: list[dict], stored: list[dict]) -> dict:
    """
    figures["history"] for a fresh extraction. The current statement's own column is the
    scored year: only its operating cash flow is taken from the history pass, so extraction
    noise on that column never shows as a restatement.
    """
    fy0_end = parse_period_end(figures.get("reportingPeriod")) or max(
        (p["periodEnd"] for p in current if p.get("periodMonths") == 12), default=None)
    fy0_ocf, periods = None, []
    for p in current:
        if p["periodEnd"] == fy0_end and p.get("periodMonths") == 12:
            fy0_ocf = (p.get("figures") or {}).get("operatingCashFlow")
        else:
            periods.append(p)
    # One column per period for the Review step: the newest document wins and the
    # differences it hides are kept as notes. The current statement's own year is
    # never a column; it is the scored figures.
    fy0 = {"periodEnd": fy0_end, "periodMonths": 12, "source": "current", "audited": True,
           "figures": {**figures, "operatingCashFlow": fy0_ocf}} if fy0_end else None
    merged, notes = merge_periods(([fy0] if fy0 else []) + [*periods, *extra, *stored])
    return {
        "rcNumber"            : rc,
        "fy0PeriodEnd"        : fy0_end,
        "fy0OperatingCashFlow": fy0_ocf,
        "periods"             : [p for p in merged if p.get("source") != "current"],
        "extractionNotes"     : notes,
        "analystComment"      : None,
    }


async def _get_draft(assessment_id: int, email: str, tenant_id: int, db: AsyncSession):
    result = await db.execute(
        select(Assessment).where(and_(
            Assessment.id         == assessment_id,
            Assessment.user_email == email,
            Assessment.tenant_id  == tenant_id,
            Assessment.status     == "draft",
            Assessment.deleted_at == None,
        ))
    )
    return result.scalar_one_or_none()


# ── POST /assessment/extract ──────────────────────────────────
@router.post("/extract")
@limiter.limit("10/minute")
async def extract(
    request       : Request,
    financial_pdf : list[UploadFile]        = File(...),  # one PDF
    rating_pdf    : list[UploadFile] | None = File(None),
    cp_terms_pdf  : list[UploadFile] | None = File(None),
    prior_pdf     : list[UploadFile] | None = File(None),  # an older audited statement (history)
    older_pdf     : list[UploadFile] | None = File(None),  # a second older audited statement (history)
    interim_pdf   : list[UploadFile] | None = File(None),  # half-year interim report (history)
    client_name   : str | None              = Form(None),
    rc_number     : str | None              = Form(None),
    sector        : str | None              = Form(None),  # api/fi.py SECTORS code
    instrument    : str | None              = Form(None),  # api/instruments.py code
    terms         : str | None              = Form(None),  # JSON: a loan's facility request, kept with the draft
    draft_id      : int | None              = Form(None),
    current_user  : dict                    = Depends(get_current_user),
    db            : AsyncSession            = Depends(get_db),
):
    user = await _get_user(current_user["email"], current_user["tenant_id"], db)
    await _check_quota(user, db)
    mode    = await _history_mode(current_user["tenant_id"], db)
    fi_mode = await _fi_mode(current_user["tenant_id"], db)
    sector  = normalise_sector(sector) if fi_mode != "off" else None

    # Check every file before charging, so a bad upload never costs a credit
    fin_doc    = await read_document(financial_pdf, "Financial statement")
    rating_doc = await read_document(rating_pdf, "Credit rating report") if rating_pdf else None
    cp_doc     = await read_document(cp_terms_pdf, "CP terms") if cp_terms_pdf else None
    history_docs = []
    if mode != "off":
        for files, label, key in ((prior_pdf, "Prior-year statement", "prior"),
                                  (older_pdf, "Older statement", "older"),
                                  (interim_pdf, "Half-year interim", "interim")):
            if files:
                history_docs.append((key, label, await read_document(files, label)))
        if sum(_blocks_bytes(doc) for _, _, doc in history_docs) > HISTORY_MAX_TOTAL_MB * 1024 * 1024:
            raise HTTPException(
                status_code=413,
                detail=f"Prior years and interim: the files together exceed {HISTORY_MAX_TOTAL_MB}MB. "
                       "Upload smaller PDFs (only the financial statements pages) or fewer documents.",
            )

    user_id  = user.id
    debit_id = await _decrement_credits(user, db)
    try:
        return await _extract_after_charge(
            debit_id, fin_doc, rating_doc, cp_doc, history_docs, mode, sector,
            client_name, rc_number, instrument, terms, draft_id, current_user, db)
    except BaseException:
        # Any failure after the charge gives the credit back (D059)
        await db.rollback()
        await _refund_credit(user_id, debit_id, db)
        raise


async def _extract_after_charge(debit_id, fin_doc, rating_doc, cp_doc, history_docs, mode, sector,
                                client_name, rc_number, instrument, terms, draft_id, current_user, db) -> dict:
    # The scored statement and the history documents are read in parallel. Only the
    # scored statement can fail the extraction; a failed history document is a warning.
    gate = asyncio.Semaphore(HISTORY_AI_CONCURRENCY)

    async def history_read(doc, key):
        async with gate:
            return await extract_periods(doc, key)

    async def fi_read(doc):
        async with gate:
            return await extract_fi(doc)

    jobs = [extract_figures(fin_doc)]
    if mode != "off":
        jobs.append(history_read(fin_doc, "current"))
        jobs += [history_read(doc, key) for key, _, doc in history_docs]
    # FI figures for a financial issuer: a second read of the scored statement (D050)
    if sector in FI_SECTORS:
        jobs.append(fi_read(fin_doc))
    outcomes = await asyncio.gather(*jobs, return_exceptions=True)
    fi_outcome = outcomes.pop() if sector in FI_SECTORS else None

    if isinstance(outcomes[0], BaseException):
        if isinstance(outcomes[0], RuntimeError):
            raise HTTPException(status_code=502, detail=str(outcomes[0]))
        raise outcomes[0]
    figures = outcomes[0]
    result  = {"figures": figures}

    if sector:
        figures["sector"] = sector
    if await _instrument_mode(current_user["tenant_id"], db) != "off":
        figures["instrument"] = normalise_instrument(instrument) or "cp"
        # A loan's facility request comes before the statements; keep it with the draft so a
        # resumed loan still has its terms (D054)
        if figures["instrument"] == "loan" and terms:
            try:
                cleaned = clean_terms("loan", json.loads(terms))
            except (ValueError, TypeError):
                cleaned = None
            if cleaned:
                figures["terms"] = cleaned
    if sector in FI_SECTORS:
        if isinstance(fi_outcome, BaseException):
            log.warning("FI extraction failed: %r", fi_outcome)
            figures["fi"] = {}
            result["fiWarning"] = ("Financial-institution figures could not be read: "
                                   f"{fi_outcome if isinstance(fi_outcome, RuntimeError) else 'unexpected error'}. "
                                   "Enter them on the Review Data step.")
        else:
            figures["fi"] = fi_outcome

    if mode != "off":
        warnings, extra = [], []
        current = outcomes[1] if not isinstance(outcomes[1], BaseException) else []
        if isinstance(outcomes[1], BaseException):
            warnings.append("Prior-year columns of the financial statement could not be read: "
                            f"{outcomes[1] if isinstance(outcomes[1], RuntimeError) else 'unexpected error'}")
        for (key, label, _), outcome in zip(history_docs, outcomes[2:]):
            if isinstance(outcome, BaseException):
                log.warning("History extraction failed for %s: %r", key, outcome)
                warnings.append(f"{label} could not be read: "
                                f"{outcome if isinstance(outcome, RuntimeError) else 'unexpected error'}")
            elif not outcome:
                warnings.append(f"{label}: no usable period columns were found.")
            else:
                extra += outcome
        rc = normalise_rc(rc_number)
        stored = []
        if rc:
            _, stored = await load_periods(db, current_user["tenant_id"], rc)
        figures["history"] = _build_history(figures, rc, current, extra, stored)
        result["historyWarnings"] = warnings
        result["storedPeriods"]   = len(stored)

    if rating_doc:
        try:
            result["ratingData"] = await extract_rating(rating_doc)
        except RuntimeError as e:
            result["ratingError"] = str(e)

    if cp_doc:
        try:
            result["cpTerms"] = await extract_cp_terms(cp_doc)
        except RuntimeError as e:
            result["cpTermsError"] = str(e)

    # Create or update draft
    draft = None
    if draft_id:
        draft = await _get_draft(draft_id, current_user["email"], current_user["tenant_id"], db)

    if draft:
        draft.client_name       = client_name or draft.client_name
        draft.figures           = figures
        draft.extracted_figures = figures
        draft.updated_at        = datetime.now(timezone.utc)
    else:
        draft = Assessment(
            user_email        = current_user["email"],
            tenant_id         = current_user["tenant_id"],
            client_name       = client_name,
            figures           = figures,
            extracted_figures = figures,
            status            = "draft",
        )
        db.add(draft)

    await db.commit()
    await db.refresh(draft)
    result["draftId"] = draft.id
    try:
        await _link_debit(debit_id, draft.id, db)
    except Exception:
        # The draft is saved and paid for; a ledger link failure must not refund it
        await db.rollback()
        log.exception("Linking debit %s to draft %s failed", debit_id, draft.id)

    return result


# ── POST /assessment/extract-cp ───────────────────────────────
@router.post("/extract-cp")
@limiter.limit("10/minute")
async def extract_cp(
    request      : Request,
    cp_terms_pdf : list[UploadFile] = File(...),  # one PDF
    current_user : dict             = Depends(get_current_user),
    db           : AsyncSession     = Depends(get_db),
):
    # Not charged, but only users with credits or a paid draft may use the AI (D059)
    await _check_terms_access(await _get_user(current_user["email"], current_user["tenant_id"], db), db)
    cp_doc = await read_document(cp_terms_pdf, "CP terms")
    try:
        cp_terms = await extract_cp_terms(cp_doc)
    except RuntimeError as e:
        raise HTTPException(status_code=502, detail=str(e))
    return {"cpTerms": cp_terms}


# ── POST /assessment/extract-terms ────────────────────────────
@router.post("/extract-terms")
@limiter.limit("10/minute")
async def extract_terms(
    request      : Request,
    terms_pdf    : list[UploadFile] = File(...),  # one PDF
    instrument   : str              = Form(...),
    current_user : dict             = Depends(get_current_user),
    db           : AsyncSession     = Depends(get_db),
):
    """Bond or note terms from a pricing supplement or term sheet (D052). Loans are entered by hand."""
    if normalise_instrument(instrument) != "bond":
        raise HTTPException(status_code=400, detail="Terms can be read from a document for bonds and notes only.")
    if await _instrument_mode(current_user["tenant_id"], db) == "off":
        raise HTTPException(status_code=403, detail="Bond assessments are not switched on for this workspace.")
    await _check_terms_access(await _get_user(current_user["email"], current_user["tenant_id"], db), db)
    doc = await read_document(terms_pdf, "Bond terms")
    try:
        terms = await extract_bond_terms(doc)
    except RuntimeError as e:
        raise HTTPException(status_code=502, detail=str(e))
    return {"terms": terms}


# ── POST /assessment/preview ──────────────────────────────────
@router.post("/preview")
@limiter.limit("30/minute")
async def preview_scores(
    request      : Request,
    body         : FiguresBody,
    current_user : dict         = Depends(get_current_user),
    db           : AsyncSession = Depends(get_db),
):
    """Score figures without AI, quota or saving. The Scores step uses it so the
    preview always comes from the same engine as the saved result."""
    result = compute_all_ratios(body.figures)
    mode   = await _history_mode(current_user["tenant_id"], db)
    result["history"] = _history_for(body.figures, mode)
    result["fi"]      = await _fi_for(body.figures, await _fi_mode(current_user["tenant_id"], db), db)
    result.update(_service_extras(body.figures, result["ratios"],
                                  await _instrument_mode(current_user["tenant_id"], db)))
    return result


# ── POST /assessment/run ──────────────────────────────────────
@router.post("/run")
@limiter.limit("10/minute")
async def run_assessment(
    request      : Request,
    body         : RunAssessmentBody,
    current_user : dict          = Depends(get_current_user),
    db           : AsyncSession  = Depends(get_db),
):
    user = await _get_user(current_user["email"], current_user["tenant_id"], db)

    # Idempotency — if draft already completed (e.g. client timeout + retry), return existing result
    if body.draftId:
        existing = await db.execute(
            select(Assessment).where(and_(
                Assessment.id         == body.draftId,
                Assessment.user_email == current_user["email"],
                Assessment.tenant_id  == current_user["tenant_id"],
                Assessment.status     == "complete",
                Assessment.deleted_at == None,
            ))
        )
        completed = existing.scalar_one_or_none()
        if completed:
            return {
                "assessmentId": completed.id,
                "totalScore"  : completed.total_score,
                "maxScore"    : completed.max_score,
                "cutoff"      : CUTOFF_SCORE,
                "modelVersion": completed.model_version,
                "eligible"    : completed.eligible,
                "ratios"      : completed.ratios,
                "narrative"   : completed.narrative,
                "history"     : completed.history,
                "fi"          : completed.fi,
                "instrument"  : completed.instrument or "cp",
                **_service_extras(completed.figures or {}, completed.ratios or [], "on" if completed.instrument else "off"),
                "clientInfo"  : {**body.clientInfo, "totalScore": completed.total_score, "eligible": completed.eligible},
            }

    figures      = normalise_rates(body.figures)
    instrument   = _apply_instrument(figures, await _instrument_mode(current_user["tenant_id"], db))
    score_result = compute_all_ratios(figures)
    mode         = await _history_mode(current_user["tenant_id"], db)
    history      = _history_for(figures, mode)
    fi_mode      = await _fi_mode(current_user["tenant_id"], db)
    fi           = await _fi_for(figures, fi_mode, db)
    sector       = normalise_sector(figures.get("sector")) if fi_mode != "off" else None
    if needs_comment(history):
        raise HTTPException(
            status_code=422,
            detail="The half-year interim triggered an early warning. Add an analyst comment on the Scores step before running.",
        )

    client_info = {
        **body.clientInfo,
        "totalScore": score_result["total_score"],
        "eligible"  : score_result["eligible"],
        "history"   : history,
    }

    # Pay for the run (D059). A run that finishes the user's own draft was paid at /extract; it
    # claims the draft, so a double click or retry cannot run it twice. Any other run costs a credit.
    user_id  = user.id
    claimed  = bool(body.draftId) and await _claim_draft(
        body.draftId, current_user["email"], current_user["tenant_id"], db)
    debit_id = None
    if not claimed:
        if body.draftId:
            state = (await db.execute(
                select(Assessment.status).where(and_(
                    Assessment.id         == body.draftId,
                    Assessment.user_email == current_user["email"],
                    Assessment.tenant_id  == current_user["tenant_id"],
                    Assessment.deleted_at.is_(None),
                ))
            )).scalar_one_or_none()
            if state == "running":
                raise HTTPException(status_code=409, detail="This assessment is already running. Wait for it to finish.")
        await _check_quota(user, db)
        debit_id = await _decrement_credits(user, db)

    try:
        narrative = await generate_narrative(
            figures,
            score_result["ratios"],
            client_info,
        )

        # Finish the claimed draft or create a new assessment
        assessment = None
        if claimed:
            assessment = (await db.execute(
                select(Assessment).where(and_(Assessment.id == body.draftId, Assessment.status == "running"))
            )).scalar_one_or_none()

        if assessment:
            assessment.client_name       = body.clientInfo.get("clientName")
            assessment.credit_rating     = body.clientInfo.get("creditRating")
            assessment.review_date       = body.clientInfo.get("reviewDate")
            assessment.total_score       = score_result["total_score"]
            assessment.max_score         = score_result["max_score"]
            assessment.model_version     = score_result["model_version"]
            assessment.eligible          = score_result["eligible"]
            assessment.figures           = figures
            assessment.extracted_figures = body.extractedFigures
            assessment.ratios            = score_result["ratios"]
            assessment.narrative         = narrative
            assessment.history           = history
            assessment.rc_number         = (history or {}).get("rcNumber")
            assessment.sector            = sector
            assessment.fi                = fi
            assessment.instrument        = instrument
            assessment.status            = "complete"
            assessment.updated_at        = datetime.now(timezone.utc)
        else:
            assessment = Assessment(
                user_email        = current_user["email"],
                tenant_id         = current_user["tenant_id"],
                client_name       = body.clientInfo.get("clientName"),
                credit_rating     = body.clientInfo.get("creditRating"),
                review_date       = body.clientInfo.get("reviewDate"),
                total_score       = score_result["total_score"],
                max_score         = score_result["max_score"],
                model_version     = score_result["model_version"],
                eligible          = score_result["eligible"],
                figures           = figures,
                extracted_figures = body.extractedFigures,
                ratios            = score_result["ratios"],
                narrative         = narrative,
                history           = history,
                rc_number         = (history or {}).get("rcNumber"),
                sector            = sector,
                fi                = fi,
                instrument        = instrument,
                status            = "complete",
            )
            db.add(assessment)

        await db.commit()
        await db.refresh(assessment)
    except BaseException as e:
        # A failed run gives back what it took: the draft, or the credit (D059)
        await db.rollback()
        if claimed:
            await _release_draft(body.draftId, db)
        if debit_id is not None:
            await _refund_credit(user_id, debit_id, db)
        if isinstance(e, RuntimeError):
            raise HTTPException(status_code=502, detail=str(e)) from e
        raise

    if debit_id is not None:
        try:
            await _link_debit(debit_id, assessment.id, db)
        except Exception:
            await db.rollback()
            log.exception("Linking debit %s to assessment %s failed", debit_id, assessment.id)

    # Keep the reviewed figures for the next assessment of this issuer. A storage
    # failure never fails the run: the result is already saved.
    if history and history.get("rcNumber"):
        try:
            await save_periods(db, current_user["tenant_id"], history["rcNumber"],
                               body.clientInfo.get("clientName"), periods_to_store(figures), assessment.id)
        except Exception:
            await db.rollback()
            log.exception("Saving issuer history failed for assessment %s", assessment.id)

    return {
        "assessmentId": assessment.id,
        "totalScore"  : score_result["total_score"],
        "maxScore"    : score_result["max_score"],
        "cutoff"      : score_result["cutoff"],
        "modelVersion": score_result["model_version"],
        "eligible"    : score_result["eligible"],
        "ratios"      : score_result["ratios"],
        "narrative"   : narrative,
        "history"     : history,
        "fi"          : fi,
        "instrument"  : instrument or "cp",
        **_service_extras(figures, score_result["ratios"], "on" if instrument else "off"),
        "clientInfo"  : client_info,
    }


# ── POST /assessment/report ───────────────────────────────────
@router.post("/report")
async def generate_report(
    body         : ReportBody,
    current_user : dict         = Depends(get_current_user),
    db           : AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Assessment).where(and_(
            Assessment.id         == body.assessment_id,
            Assessment.user_email == current_user["email"],
            Assessment.tenant_id  == current_user["tenant_id"],
            Assessment.deleted_at == None,
        ))
    )
    assessment = result.scalar_one_or_none()
    if not assessment:
        raise HTTPException(status_code=404, detail="Assessment not found.")

    # Apply narrative overrides without mutating DB object
    if body.narrative_overrides:
        class _Proxy:
            pass
        proxy = _Proxy()
        proxy.__dict__.update(assessment.__dict__)
        proxy.narrative = {**(assessment.narrative or {}), **body.narrative_overrides}
        target = proxy
    else:
        target = assessment

    try:
        pdf_bytes = build_pdf(target)
    except Exception:
        # Internals stay in the log, not the browser (D060)
        log.exception("PDF generation failed for assessment %s", assessment.id)
        raise HTTPException(status_code=500, detail="The PDF report could not be built. Please try again or contact support.")

    return Response(
        content    = pdf_bytes,
        media_type = "application/pdf",
        headers    = {"Content-Disposition": _content_disposition(assessment.client_name)},
    )


def _content_disposition(client_name: str | None) -> str:
    """
    Download header that works for any client name (D062). Header values must be Latin-1, so
    a name such as "Ọlá Foods" broke the download. An ASCII filename (accents dropped, unsafe
    characters replaced) plus an RFC 5987 filename* that keeps the real name.
    """
    name  = " ".join(str(client_name or "Report").split())[:120] or "Report"
    ascii_name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    ascii_name = re.sub(r"[^A-Za-z0-9._-]+", "_", ascii_name).strip("_") or "Report"
    utf8_name  = quote(f"SmartRisk_{name.replace(' ', '_')}.pdf", safe="")
    return f'attachment; filename="SmartRisk_{ascii_name}.pdf"; filename*=UTF-8\'\'{utf8_name}'


# ── GET /assessment/draft ─────────────────────────────────────
@router.get("/draft")
async def get_draft(
    current_user : dict         = Depends(get_current_user),
    db           : AsyncSession = Depends(get_db),
):
    cutoff = datetime.now(timezone.utc) - timedelta(days=7)
    result = await db.execute(
        select(Assessment)
        .where(and_(
            Assessment.user_email == current_user["email"],
            Assessment.tenant_id  == current_user["tenant_id"],
            Assessment.status     == "draft",
            Assessment.deleted_at == None,
            Assessment.created_at >= cutoff,
        ))
        .order_by(Assessment.created_at.desc())
        .limit(1)
    )
    draft = result.scalar_one_or_none()
    if not draft:
        return None
    return {
        "id"        : draft.id,
        "clientName": draft.client_name,
        "figures"   : normalise_rates(draft.figures) if draft.figures else draft.figures,
        "createdAt" : draft.created_at.isoformat(),
    }


# ── GET /assessment/history ───────────────────────────────────
@router.get("/history")
async def history(
    page         : int          = 1,
    page_size    : int          = 20,
    current_user : dict         = Depends(get_current_user),
    db           : AsyncSession = Depends(get_db),
):
    page_size = max(1, min(page_size, 50))
    offset    = (max(1, page) - 1) * page_size

    result = await db.execute(
        select(Assessment)
        .where(and_(
            Assessment.user_email == current_user["email"],
            Assessment.tenant_id  == current_user["tenant_id"],
            Assessment.status.notin_(("draft", "running")),
            Assessment.deleted_at == None,
        ))
        .order_by(Assessment.created_at.desc())
        .offset(offset)
        .limit(page_size)
    )
    rows = result.scalars().all()

    return [
        {
            "id"          : r.id,
            "clientName"  : r.client_name,
            "creditRating": r.credit_rating,
            "reviewDate"  : r.review_date,
            "totalScore"  : r.total_score,
            "maxScore"    : r.max_score,
            "eligible"    : r.eligible,
            "instrument"  : r.instrument,
            "createdAt"   : r.created_at.isoformat(),
            "updatedAt"   : r.updated_at.isoformat() if r.updated_at else None,
        }
        for r in rows
    ]


# ── GET /assessment/issuer/{rc_number} ────────────────────────
@router.get("/issuer/{rc_number}")
async def issuer_history(
    rc_number    : str,
    current_user : dict         = Depends(get_current_user),
    db           : AsyncSession = Depends(get_db),
):
    """Periods already stored for this issuer on this tenant (Upload step notice)."""
    if await _history_mode(current_user["tenant_id"], db) == "off":
        return {"found": False, "periods": []}
    issuer, periods = await load_periods(db, current_user["tenant_id"], rc_number)
    if not issuer:
        return {"found": False, "periods": []}
    from api.history import period_label
    return {
        "found"  : True,
        "name"   : issuer.name,
        "periods": [{"label": period_label(p), "periodEnd": p["periodEnd"], "audited": p["audited"]} for p in periods],
    }


# ── GET /assessment/{id} ──────────────────────────────────────
@router.get("/{assessment_id}")
async def get_assessment(
    assessment_id : int,
    current_user  : dict         = Depends(get_current_user),
    db            : AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Assessment).where(and_(
            Assessment.id         == assessment_id,
            Assessment.user_email == current_user["email"],
            Assessment.tenant_id  == current_user["tenant_id"],
            Assessment.deleted_at == None,
        ))
    )
    assessment = result.scalar_one_or_none()
    if not assessment:
        raise HTTPException(status_code=404, detail="Assessment not found.")

    return {
        "id"          : assessment.id,
        "clientName"  : assessment.client_name,
        "creditRating": assessment.credit_rating,
        "reviewDate"  : assessment.review_date,
        "totalScore"  : assessment.total_score,
        "maxScore"    : assessment.max_score,
        "modelVersion": assessment.model_version,
        "eligible"    : assessment.eligible,
        "figures"     : assessment.figures,
        "ratios"      : assessment.ratios,
        "narrative"   : assessment.narrative,
        "history"     : assessment.history,
        "sector"      : assessment.sector,
        "fi"          : assessment.fi,
        "instrument"  : assessment.instrument or "cp",
        **_service_extras(assessment.figures or {}, assessment.ratios or [], "on" if assessment.instrument else "off"),
        "createdAt"   : assessment.created_at.isoformat(),
        "updatedAt"   : assessment.updated_at.isoformat() if assessment.updated_at else None,
    }


# ── PATCH /assessment/{id}/narrative ─────────────────────────
@router.patch("/{assessment_id}/narrative")
async def update_narrative(
    assessment_id : int,
    body          : NarrativeBody,
    current_user  : dict         = Depends(get_current_user),
    db            : AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Assessment).where(and_(
            Assessment.id         == assessment_id,
            Assessment.user_email == current_user["email"],
            Assessment.tenant_id  == current_user["tenant_id"],
            Assessment.deleted_at == None,
        ))
    )
    assessment = result.scalar_one_or_none()
    if not assessment:
        raise HTTPException(status_code=404, detail="Assessment not found.")

    assessment.narrative  = body.narrative
    assessment.updated_at = datetime.now(timezone.utc)
    await db.commit()
    return {"saved": True}


# ── PATCH /assessment/{id}/figures ────────────────────────────
@router.patch("/{assessment_id}/figures")
async def update_draft_figures(
    assessment_id : int,
    body          : FiguresBody,
    current_user  : dict         = Depends(get_current_user),
    db            : AsyncSession = Depends(get_db),
):
    draft = await _get_draft(
        assessment_id, current_user["email"], current_user["tenant_id"], db
    )
    if not draft:
        raise HTTPException(status_code=404, detail="Draft not found.")

    draft.figures    = body.figures
    draft.updated_at = datetime.now(timezone.utc)
    await db.commit()
    return {"saved": True}


# ── DELETE /assessment/{id} ───────────────────────────────────
@router.delete("/{assessment_id}")
async def delete_assessment(
    assessment_id : int,
    draft_only    : bool         = False,
    current_user  : dict         = Depends(get_current_user),
    db            : AsyncSession = Depends(get_db),
):
    # draft_only: the app clearing its screen; a finished assessment with this id is kept (D059)
    conditions = [
        Assessment.id         == assessment_id,
        Assessment.user_email == current_user["email"],
        Assessment.tenant_id  == current_user["tenant_id"],
        Assessment.deleted_at.is_(None),
    ]
    if draft_only:
        conditions.append(Assessment.status == "draft")
    result = await db.execute(select(Assessment).where(and_(*conditions)))
    assessment = result.scalar_one_or_none()
    if not assessment:
        raise HTTPException(status_code=404, detail="Assessment not found.")

    assessment.deleted_at = datetime.now(timezone.utc)
    await db.commit()
    return {"deleted": True}
