"""Receipt notifications. Missing credentials never become a fake send."""
import os
import smtplib
from email.message import EmailMessage

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import NotificationLog, Order, User


def statuses(db: Session, order_id: str) -> list[dict]:
    rows = db.scalars(select(NotificationLog).where(NotificationLog.order_id == order_id))
    return [{"channel": row.channel, "status": row.status, "detail": row.detail} for row in rows]


def _record(db: Session, user: User, order: Order, channel: str, status: str, detail: str) -> dict:
    existing = db.scalar(select(NotificationLog).where(NotificationLog.order_id == order.id, NotificationLog.channel == channel))
    if existing:
        return {"channel": existing.channel, "status": existing.status, "detail": existing.detail}
    row = NotificationLog(user_id=user.id, order_id=order.id, channel=channel, status=status, detail=detail)
    db.add(row)
    db.commit()
    return {"channel": channel, "status": status, "detail": detail}


def _send_email(user: User, order: Order) -> tuple[str, str]:
    host = os.getenv("SMTP_HOST", "").strip()
    sender = os.getenv("SMTP_FROM", "").strip()
    if not host or not sender:
        return "NOT_CONFIGURED", "SMTP_HOST and SMTP_FROM are not set, so no email was sent."
    if not user.email:
        return "SKIPPED", "The account has no registered email."
    message = EmailMessage()
    message["Subject"] = f"Twiggy order {order.id}"
    message["From"] = sender
    message["To"] = user.email
    message.set_content(
        f"Order {order.id} from {order.restaurant.name} is {order.status}. "
        f"Total Rs {order.total_amount}. Delivery to {order.delivery_address}. "
        f"Estimated delivery {order.estimated_delivery_minutes} minutes."
    )
    try:
        with smtplib.SMTP(host, int(os.getenv("SMTP_PORT", "587")), timeout=10) as smtp:
            if os.getenv("SMTP_STARTTLS", "1") == "1":
                smtp.starttls()
            username = os.getenv("SMTP_USERNAME", "")
            password = os.getenv("SMTP_PASSWORD", "")
            if username:
                smtp.login(username, password)
            smtp.send_message(message)
        return "SENT", "Receipt emailed to the registered address."
    except Exception:
        return "FAILED", "Email delivery failed. The order itself was kept."


def send_receipt(db: Session, user: User, order: Order) -> list[dict]:
    email_status, email_detail = _send_email(user, order)
    results = [
        _record(db, user, order, "email", email_status, email_detail),
        _record(db, user, order, "whatsapp", "SKIPPED", "WhatsApp is not part of the M1-M5 account or backend."),
        _record(db, user, order, "sms", "SKIPPED", "SMS is not part of the M1-M5 account or backend."),
    ]
    return results
