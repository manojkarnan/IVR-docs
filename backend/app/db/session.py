import logging
import time
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from app.core.config import settings

_db_logger = logging.getLogger("leadflow.db")

_db_url = settings.active_database_url()
_is_sqlite = _db_url.startswith("sqlite")
_is_sqlite_memory = _is_sqlite and ":memory:" in _db_url

import os
_on_vercel = bool(os.environ.get("VERCEL"))
_pool_kwargs = (
    {}
    if _is_sqlite_memory
    else (
        {"pool_size": 50, "max_overflow": 50, "pool_timeout": 30, "pool_recycle": 1800, "pool_pre_ping": True}
        if _is_sqlite
        else {
            "pool_size": 5 if _on_vercel else 10,
            "max_overflow": 5 if _on_vercel else 10,
            "pool_timeout": 15,
            "pool_recycle": 120,
            "pool_pre_ping": False,
        }
    )
)

engine = create_engine(
    _db_url,
    **_pool_kwargs,
    connect_args=settings.database_connect_args(),
)


@event.listens_for(engine, "before_cursor_execute")
def _before_cursor_execute(conn, cursor, statement, parameters, context, executemany):
    conn.info.setdefault("_query_start_times", []).append(time.perf_counter())


@event.listens_for(engine, "after_cursor_execute")
def _after_cursor_execute(conn, cursor, statement, parameters, context, executemany):
    starts = conn.info.get("_query_start_times")
    if not starts:
        return
    duration_ms = (time.perf_counter() - starts.pop()) * 1000.0
    summary = " ".join(statement.split())[:100]
    _db_logger.info("DB query %.2fms | %s", duration_ms, summary)

if _is_sqlite:
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragmas(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.execute("PRAGMA synchronous=NORMAL")
        cursor.execute("PRAGMA busy_timeout=5000")
        cursor.execute("PRAGMA temp_store=MEMORY")
        cursor.execute("PRAGMA cache_size=-32000")
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
