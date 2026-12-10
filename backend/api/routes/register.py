from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_, update
from pydantic import BaseModel, Field
from html import escape
from datetime import datetime, timedelta, timezone
import logging
import secrets
import resend
import os

from api.models import Tenant, User, Registration, CreditTransaction
from api.credits import new_expiry
from api.deps import get_db, limiter
from api.allowlist import normalize_email, is_personal, get_entry

router = APIRouter()
log    = logging.getLogger(__name__)

FREE_CREDITS       = 2
VERIFICATION_EXPIRY = 24  # hours
RESEND_AFTER_MINUTES = 5  # a new verification email for the same address at most this often (D060)

# ── Schemas ───────────────────────────────────────────────────
class RegisterBody(BaseModel):
    email   : str
    name    : str           = Field(min_length=1, max_length=120)
    company : str | None    = Field(default=None, max_length=200)
    hostname: str


class VerifyEmailBody(BaseModel):
    token: str


# ── Helpers ───────────────────────────────────────────────────
def _validate_email(email: str) -> str:
    try:
        return normalize_email(email)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


async def _check_personal_allowed(db: AsyncSession, tenant_id: int, email: str) -> None:
    # Personal domains (gmail, yahoo, ...) only register when an admin
    # allowlisted the address on this tenant and has not revoked it.
    if not is_personal(email):
        return
    entry = await get_entry(db, tenant_id, email)
    if entry is None or entry.revoked_at is not None:
        raise HTTPException(status_code=400, detail="Please use your work email address to register.")


async def _send_verification_email(email: str, name: str, token: str, tenant_name: str, hostname: str):
    is_local   = hostname in ("localhost", "127.0.0.1")
    scheme     = "http" if is_local else "https"
    port_str   = ":5173" if is_local else ""
    verify_url = f"{scheme}://{hostname}{port_str}/verify-email?token={token}"
    resend.api_key = os.getenv("RESEND_API_KEY")
    try:
        resend.Emails.send({
            "from"   : "SmartRisk Credit <noreply@smartrisksheets.com>",
            "to"     : [email],
            "subject": f"Verify your {tenant_name} account",  # plain text, not HTML
            "html"   : f"""
                <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:32px;">
                    <h2 style="color:#1F2854;margin-bottom:4px;">{escape(tenant_name)}</h2>
                    <p style="color:#5A5A5A;font-size:14px;margin-bottom:24px;">Hi {escape(name)}, welcome to SmartRisk Credit.</p>
                    <p style="color:#5A5A5A;font-size:14px;margin-bottom:24px;">
                        Click the button below to verify your email and activate your account.
                        You'll receive <strong>2 free assessment credits</strong> on activation.
                    </p>
                    <a href="{verify_url}"
                       style="display:inline-block;background:#1F2854;color:#fff;padding:14px 28px;
                              border-radius:8px;text-decoration:none;font-size:15px;font-weight:bold;">
                        Verify Email & Activate Account
                    </a>
                    <p style="color:#888;font-size:12px;margin-top:24px;">
                        This link expires in {VERIFICATION_EXPIRY} hours.<br>
                        If you did not create an account, ignore this email.
                    </p>
                    <p style="color:#aaa;font-size:11px;margin-top:8px;">
                        Or copy this link: {verify_url}
                    </p>
                </div>
            """,
        })
    except Exception as e:
        log.error("Verification email failed: %s", type(e).__name__)
        raise HTTPException(status_code=503, detail="Failed to send verification email. Please try again.")


# ── POST /auth/register ───────────────────────────────────────
@router.post("/register")
@limiter.limit("3/hour")
async def register(
    request: Request,
    body   : RegisterBody,
    db     : AsyncSession = Depends(get_db),
):
    email = _validate_email(body.email)

    # Resolve tenant
    result = await db.execute(select(Tenant).where(Tenant.hostname == body.hostname))
    tenant = result.scalar_one_or_none()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not configured.")

    await _check_personal_allowed(db, tenant.id, email)

    # Check if already registered and verified
    result = await db.execute(
        select(User).where(and_(
            User.email     == email,
            User.tenant_id == tenant.id,
        ))
    )
    existing_user = result.scalar_one_or_none()

    # Always return same response to prevent email enumeration
    SUCCESS_MSG = {"ok": True, "message": f"Verification email sent to {email}. Check your inbox."}

    if existing_user and existing_user.verified:
        return {
            "ok"     : True,
            "already_verified": True,
            "message": "This email is already registered and verified. Please sign in instead.",
        }

    # Find existing pending registration
    result = await db.execute(
        select(Registration).where(and_(
            Registration.email     == email,
            Registration.tenant_id == tenant.id,
            Registration.verified  == False,
        ))
    )
    existing_reg = result.scalar_one_or_none()

    # Same answer, no new email, if a link went to this address a moment ago: stops
    # anyone flooding an inbox through this form from many IPs (D060)
    if existing_reg is not None:
        issued = existing_reg.token_expires_at - timedelta(hours=VERIFICATION_EXPIRY)
        if issued.tzinfo is None:
            issued = issued.replace(tzinfo=timezone.utc)
        if issued > datetime.now(timezone.utc) - timedelta(minutes=RESEND_AFTER_MINUTES):
            return SUCCESS_MSG

    token      = secrets.token_urlsafe(48)
    expires_at = datetime.now(timezone.utc) + timedelta(hours=VERIFICATION_EXPIRY)

    if existing_reg:
        # Update existing record — no duplicate rows
        existing_reg.verification_token = token
        existing_reg.token_expires_at   = expires_at
        existing_reg.name               = body.name.strip()
        existing_reg.company            = body.company.strip() if body.company else None
    else:
        db.add(Registration(
            email              = email,
            tenant_id          = tenant.id,
            name               = body.name.strip(),
            company            = body.company.strip() if body.company else None,
            verification_token = token,
            token_expires_at   = expires_at,
        ))

    await db.commit()

    # Send verification email
    await _send_verification_email(email, body.name.strip(), token, tenant.client_name, body.hostname)

    return SUCCESS_MSG


# ── POST /auth/verify-email ───────────────────────────────────
@router.post("/verify-email")
async def verify_email(body: VerifyEmailBody, db: AsyncSession = Depends(get_db)):
    token = body.token
    # Find registration by token
    result = await db.execute(
        select(Registration).where(
            and_(
                Registration.verification_token == token,
                Registration.verified           == False,
            )
        )
    )
    reg = result.scalar_one_or_none()

    if not reg:
        raise HTTPException(status_code=400, detail="Invalid or already used verification link.")

    # Check expiry
    expires = reg.token_expires_at
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=timezone.utc)
    if datetime.now(timezone.utc) > expires:
        raise HTTPException(status_code=400, detail="Verification link has expired. Please register again.")

    # The allowlist entry may have been revoked since the link was sent
    await _check_personal_allowed(db, reg.tenant_id, reg.email)

    # Claim the link atomically: a double click cannot verify twice (D063)
    claimed = await db.execute(
        update(Registration)
        .where(and_(Registration.id == reg.id, Registration.verified == False))  # noqa: E712
        .values(verified=True)
        .returning(Registration.id)
    )
    if claimed.fetchone() is None:
        await db.rollback()
        raise HTTPException(status_code=400, detail="Invalid or already used verification link.")

    # Upsert user
    result = await db.execute(
        select(User).where(and_(
            User.email     == reg.email,
            User.tenant_id == reg.tenant_id,
        ))
    )
    user = result.scalar_one_or_none()

    granted    = 0
    expires_at = new_expiry()
    if not user:
        granted = FREE_CREDITS
        user = User(
            email             = reg.email,
            tenant_id         = reg.tenant_id,
            name              = reg.name,
            company           = reg.company,
            verified          = True,
            credits           = FREE_CREDITS,
            credits_expire_at = expires_at,
            plan              = "free",
            role              = "user",
        )
        db.add(user)
    else:
        user.verified = True
        user.name     = reg.name
        user.company  = reg.company
        if user.credits == 0:
            granted = FREE_CREDITS
            user.credits, user.credits_expire_at = FREE_CREDITS, expires_at

    await db.flush()

    # The ledger records only credits actually granted (D063)
    if granted:
        db.add(CreditTransaction(
            user_email       = reg.email,
            tenant_id        = reg.tenant_id,
            pack             = "free",
            credits_added    = granted,
            amount_kobo      = 0,
            transaction_type = "free",
            expires_at       = expires_at,
        ))

    await db.commit()

    return {
        "ok"     : True,
        "message": (f"Email verified. {granted} free credits added to your account." if granted
                    else "Email verified."),
        "email"  : reg.email,
    }