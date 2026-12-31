from __future__ import annotations

import ssl
from collections.abc import Generator
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from sqlalchemy import MetaData, create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import get_settings

NAMING_CONVENTION = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}


class Base(DeclarativeBase):
    metadata = MetaData(naming_convention=NAMING_CONVENTION)


def _normalize_db_url(raw_url: str) -> tuple[str, dict]:
    """Normalize PostgreSQL URLs for pure-Python pg8000 (Neon TLS) or SQLite dev/tests."""
    if raw_url.startswith("sqlite"):
        return raw_url, {"check_same_thread": False}

    url = raw_url
    if url.startswith("postgres://"):
        url = "postgresql+pg8000://" + url[len("postgres://") :]
    elif url.startswith("postgresql://"):
        url = "postgresql+pg8000://" + url[len("postgresql://") :]

    connect_args: dict = {}
    if url.startswith("postgresql+pg8000://"):
        parts = urlsplit(url)
        # Strip libpq-specific params (sslmode, channel_binding) that pg8000 rejects
        filtered = [
            (k, v)
            for k, v in parse_qsl(parts.query)
            if k.lower() not in ("sslmode", "channel_binding")
        ]
        url = urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(filtered), parts.fragment))
        if "neon.tech" in parts.netloc or "sslmode=require" in raw_url:
            connect_args["ssl_context"] = ssl.create_default_context()

    return url, connect_args


settings = get_settings()
_db_url, _connect_args = _normalize_db_url(settings.database_url)

engine = create_engine(
    _db_url,
    connect_args=_connect_args,
    pool_pre_ping=True,
    pool_recycle=180,
    pool_size=10 if not _db_url.startswith("sqlite") else 1,
    max_overflow=15 if not _db_url.startswith("sqlite") else 0,
    use_insertmanyvalues=True,
    future=True,
)

if _db_url.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def _sqlite_fk(dbapi_conn, _rec) -> None:
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.close()
elif _db_url.startswith("postgresql+pg8000://"):
    @event.listens_for(engine, "do_executemany")
    def _pg8000_safe_executemany(cursor, statement, parameters, context):
        # pg8000 pipelined executemany can stall on Neon PgBouncer transaction poolers;
        # execute sequentially so every statement synchronizes cleanly.
        for params in parameters:
            cursor.execute(statement, params)
        return True

SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()
