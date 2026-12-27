"""Structured security audit log. Never stores secrets, tokens or conversation text."""
import logging
import secrets

from ..db import AuditSessionLocal, utcnow
from ..models import AuditEvent

log = logging.getLogger("twiggy.audit")

SAFE_DETAIL = {
    "DIET", "ALLERGEN", "ALLERGEN_UNKNOWN", "OVER_BUDGET", "HIGH_VALUE_APPROVAL_REQUIRED",
    "HIGH_VALUE_NOT_REQUIRED", "CONFIRMATION_NOT_FOUND", "CONFIRMATION_USED", "CONFIRMATION_EXPIRED",
    "CONFIRMATION_REQUIRED", "CART_CHANGED", "UNKNOWN_TOOL", "BAD_ARGUMENTS", "UNAUTHENTICATED",
    "ORDER_NOT_FOUND", "PROMPT_INJECTION", "RATE_LIMITED", "TOOL_LIMIT", "PREVIEW", "REDACTED",
}


def new_correlation_id() -> str:
    return secrets.token_hex(8)


def record(event_type: str, *, user_id: str | None = None, correlation_id: str | None = None, detail: str = "") -> None:
    token = (detail or "").strip()
    safe = token if (not token or token in SAFE_DETAIL or (token.replace("_", "").isalnum() and len(token) <= 40)) else "REDACTED"
    correlation = correlation_id or new_correlation_id()
    log.info("audit event=%s user=%s corr=%s detail=%s", event_type, user_id or "-", correlation, safe or "-")
    try:
        with AuditSessionLocal() as db:
            db.add(AuditEvent(
                id=secrets.token_hex(12),
                user_id=user_id,
                event_type=event_type,
                correlation_id=correlation,
                detail=safe,
                created_at=utcnow(),
            ))
            db.commit()
    except Exception as exc:
        log.warning("audit write failed event=%s type=%s", event_type, type(exc).__name__)
