"""
Credit balance rules shared by every route that adds or checks credits (D063).

Credits are valid for CREDIT_VALID_DAYS after the user's most recent top-up (purchase,
free grant or admin addition): each top-up moves the whole balance's expiry forward.
An expired balance is set to 0 and the loss is written to the ledger as an "expiry" row.
"""
from datetime import datetime, timedelta, timezone

from sqlalchemy import and_, update
from sqlalchemy.ext.asyncio import AsyncSession

from api.models import CreditTransaction, User

CREDIT_VALID_DAYS = 365


def new_expiry(now: datetime | None = None) -> datetime:
    return (now or datetime.now(timezone.utc)) + timedelta(days=CREDIT_VALID_DAYS)


async def expire_if_due(db: AsyncSession, user: User) -> bool:
    """Zero an expired balance once (atomic) and log it. Returns True if credits expired.
    Commits. The caller's user object is refreshed."""
    now = datetime.now(timezone.utc)
    if user.credits_expire_at is None or user.credits_expire_at > now or user.credits <= 0:
        return False
    lost = user.credits   # read first: the ORM update below also changes the loaded object
    result = await db.execute(
        update(User)
        .where(and_(User.id == user.id, User.credits > 0,
                    User.credits_expire_at.is_not(None), User.credits_expire_at <= now))
        .values(credits=0)
        .returning(User.credits_expire_at)
    )
    if result.fetchone() is None:   # another request expired it first
        await db.commit()
        await db.refresh(user)
        return False
    db.add(CreditTransaction(
        user_email       = user.email,
        tenant_id        = user.tenant_id,
        pack             = user.plan,
        credits_added    = -lost,
        amount_kobo      = 0,
        transaction_type = "expiry",
        expires_at       = now,
        reason           = f"Credits unused for {CREDIT_VALID_DAYS} days after the last top-up",
    ))
    await db.commit()
    await db.refresh(user)
    return True
