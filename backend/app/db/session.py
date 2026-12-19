from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from app.core.config import settings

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
