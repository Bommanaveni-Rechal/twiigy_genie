from datetime import datetime, timezone

from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from . import config


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def make_engine(url: str | None = None):
    url = url or config.DATABASE_URL
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            url = "postgresql+psycopg2://" + url[len(prefix):]
            break
    kwargs = {"connect_args": {"check_same_thread": False, "timeout": 30}} if url.startswith("sqlite") else {}
    created = create_engine(url, **kwargs)
    if url.startswith("sqlite"):
        @event.listens_for(created, "connect")
        def _sqlite_pragmas(dbapi_conn, _record):
            cursor = dbapi_conn.cursor()
            cursor.execute("PRAGMA journal_mode=WAL")
            cursor.execute("PRAGMA busy_timeout=30000")
            cursor.close()
    return created


def _audit_url() -> str:
    url = config.DATABASE_URL
    if url.startswith("sqlite"):
        return url[:-3] + ".audit.db" if url.endswith(".db") else url + ".audit"
    return url


engine = make_engine()
SessionLocal = sessionmaker(engine, expire_on_commit=False)
audit_engine = make_engine(_audit_url())
AuditSessionLocal = sessionmaker(audit_engine, expire_on_commit=False)


def ensure_schema() -> None:
    from .models import AuditEvent, Base
    Base.metadata.create_all(engine)
    AuditEvent.__table__.create(audit_engine, checkfirst=True)
    if not str(engine.url).startswith("sqlite"):
        return
    with engine.begin() as conn:
        columns = [row[1] for row in conn.exec_driver_sql("PRAGMA table_info(conversations)")]
        if columns and "state" not in columns:
            conn.exec_driver_sql("ALTER TABLE conversations ADD COLUMN state JSON")
