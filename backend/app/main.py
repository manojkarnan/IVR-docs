from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse, RedirectResponse
from contextlib import asynccontextmanager
import asyncio
import logging
import os
import time

from app.core.config import settings
from app.api.v1.router import api_router
from app.db.session import SessionLocal
from app.db.base import Base
from app.db.session import engine
import app.models  # noqa: F401 — registers all models on Base.metadata for create_all

# Configure logging for the scheduler
logging.basicConfig(level=logging.INFO)


def seed_statuses(db):
    """Seed predefined statuses for Solar Rooftop Clients and Pipeline Leads."""
    from app.models.status import Status

    # Pre-existing generic statuses get category='lead'
    lead_slugs = [
        "new_lead", "contacted", "interested", "demo_scheduled",
        "proposal_sent", "negotiation", "won", "lost", "not_interested", "follow_up_required"
    ]
    for slug in lead_slugs:
        existing = db.query(Status).filter(Status.slug == slug).first()
        if existing:
            existing.category = "lead"

    # Solar Rooftop execution pipeline statuses for Clients
    solar_client_statuses = [
        {"name": "Application Stages", "slug": "application_stages", "color": "#6366F1", "order_index": 1, "category": "client"},
        {"name": "Agreement Upload", "slug": "agreement_upload", "color": "#8B5CF6", "order_index": 2, "category": "client"},
        {"name": "Installation Completed", "slug": "installation_completed", "color": "#06B6D4", "order_index": 3, "category": "client"},
        {"name": "Inspection Pending", "slug": "inspection_pending", "color": "#F59E0B", "order_index": 4, "category": "client"},
        {"name": "Discom Pending", "slug": "discom_pending", "color": "#F97316", "order_index": 5, "category": "client"},
        {"name": "Project Commissioned", "slug": "project_commissioned", "color": "#10B981", "order_index": 6, "category": "client"},
        {"name": "Subsidy Request", "slug": "subsidy_request", "color": "#3B82F6", "order_index": 7, "category": "client"},
        {"name": "Subsidy Disbursal (Pending)", "slug": "subsidy_disbursal_pending", "color": "#EC4899", "order_index": 8, "category": "client"},
        {"name": "Subsidy Disbursed", "slug": "subsidy_disbursed", "color": "#059669", "order_index": 9, "category": "client"},
    ]

    for s in solar_client_statuses:
        existing = db.query(Status).filter(Status.slug == s["slug"]).first()
        if not existing:
            db.add(Status(**s, is_system=True))
        else:
            existing.name = s["name"]
            existing.color = s["color"]
            existing.order_index = s["order_index"]
            existing.category = "client"

    db.commit()


def seed_branches(db):
    """Seed Chennai and Hosur branches if they don't exist."""
    from app.models.branch import Branch

    branches = [
        {"id": "chennai", "name": "Chennai", "code": "CHN", "is_active": True},
        {"id": "hosur", "name": "Hosur", "code": "HSR", "is_active": True},
        {"id": "both", "name": "Both Branches", "code": "BOTH", "is_active": True},
    ]

    for b in branches:
        existing = db.query(Branch).filter(Branch.id == b["id"]).first()
        if not existing:
            db.add(Branch(**b))

    db.commit()


def _migrate_notification_sent_column():
    """
    For existing SQLite databases: add new columns if they don't already exist.
    This is a no-op on non-SQLite databases (e.g., PostgreSQL).
    """
    if engine.dialect.name != "sqlite":
        return
    try:
        from sqlalchemy import text, inspect as sa_inspect
        inspector = sa_inspect(engine)

        # Add notification_sent to follow_ups
        if inspector.has_table("follow_ups"):
            columns = [c["name"] for c in inspector.get_columns("follow_ups")]
            if "notification_sent" not in columns:
                with engine.begin() as conn:
                    conn.execute(text("ALTER TABLE follow_ups ADD COLUMN notification_sent BOOLEAN NOT NULL DEFAULT 0"))
            if "branch" not in columns:
                with engine.begin() as conn:
                    conn.execute(text("ALTER TABLE follow_ups ADD COLUMN branch VARCHAR(50)"))
                    conn.execute(text("UPDATE follow_ups SET branch = (SELECT branch FROM clients WHERE clients.id = follow_ups.client_id) WHERE branch IS NULL"))

        # Add whatsapp_phone, last_active_at, and branch to users
        if inspector.has_table("users"):
            columns = [c["name"] for c in inspector.get_columns("users")]
            if "whatsapp_phone" not in columns:
                with engine.begin() as conn:
                    conn.execute(text("ALTER TABLE users ADD COLUMN whatsapp_phone VARCHAR(30)"))
            if "last_active_at" not in columns:
                with engine.begin() as conn:
                    conn.execute(text("ALTER TABLE users ADD COLUMN last_active_at TIMESTAMP"))
            if "branch" not in columns:
                with engine.begin() as conn:
                    conn.execute(text("ALTER TABLE users ADD COLUMN branch VARCHAR(50)"))
                    conn.execute(text("UPDATE users SET branch = 'chennai' WHERE role != 'admin' AND branch IS NULL"))

        # Add assigned_to and branch to clients
        if inspector.has_table("clients"):
            columns = [c["name"] for c in inspector.get_columns("clients")]
            if "assigned_to" not in columns:
                with engine.begin() as conn:
                    conn.execute(text("ALTER TABLE clients ADD COLUMN assigned_to VARCHAR(36) REFERENCES users(id)"))
            if "branch" not in columns:
                with engine.begin() as conn:
                    conn.execute(text("ALTER TABLE clients ADD COLUMN branch VARCHAR(50) DEFAULT 'chennai'"))
                    conn.execute(text("UPDATE clients SET branch = 'chennai' WHERE branch IS NULL OR branch = ''"))
            for col, col_type in [
                ("application_no", "VARCHAR(100)"),
                ("reference_no", "VARCHAR(100)"),
                ("is_lead", "BOOLEAN DEFAULT 0"),
                ("pin_code", "VARCHAR(20)"),
                ("address", "TEXT"),
                ("eb_consumer_number", "VARCHAR(50)"),
                ("aadhaar_card", "TEXT"),
                ("pan_card", "TEXT"),
                ("bank_passbook", "TEXT"),
                ("passport_photo", "TEXT"),
                ("other_docs", "JSON"),
            ]:
                if col not in columns:
                    with engine.begin() as conn:
                        conn.execute(text(f"ALTER TABLE clients ADD COLUMN {col} {col_type}"))

        # Add category to statuses if not present
        if inspector.has_table("statuses"):
            columns = [c["name"] for c in inspector.get_columns("statuses")]
            if "category" not in columns:
                with engine.begin() as conn:
                    conn.execute(text("ALTER TABLE statuses ADD COLUMN category VARCHAR(50) DEFAULT 'client'"))

        # Add token_version to section_credentials if not present (enables immediate unlock revocation on PIN change)
        if inspector.has_table("section_credentials"):
            columns = [c["name"] for c in inspector.get_columns("section_credentials")]
            if "token_version" not in columns:
                with engine.begin() as conn:
                    conn.execute(text("ALTER TABLE section_credentials ADD COLUMN token_version INTEGER NOT NULL DEFAULT 1"))

    except Exception as e:
        logging.warning("Migration check error (ignored): %s", e)


def _ensure_performance_indexes():
    """Safely create composite indexes for frequent queries if they do not exist."""
    from sqlalchemy import text
    index_statements = [
        "CREATE INDEX IF NOT EXISTS idx_follow_ups_deleted_status_date ON follow_ups (deleted_at, status, follow_up_date)",
        "CREATE INDEX IF NOT EXISTS idx_follow_ups_client_deleted_status ON follow_ups (client_id, deleted_at, status)",
        "CREATE INDEX IF NOT EXISTS idx_follow_ups_branch_deleted_status_date ON follow_ups (branch, deleted_at, status, follow_up_date)",
        "CREATE INDEX IF NOT EXISTS idx_clients_deleted_lead_branch_created ON clients (deleted_at, is_lead, branch, created_at)",
        "CREATE INDEX IF NOT EXISTS idx_clients_deleted_lead_branch_priority_created ON clients (deleted_at, is_lead, branch, priority, created_at)",
        "CREATE INDEX IF NOT EXISTS idx_clients_status_deleted ON clients (current_status_id, deleted_at)",
        "CREATE INDEX IF NOT EXISTS idx_clients_priority_deleted ON clients (priority, deleted_at)",
        "CREATE INDEX IF NOT EXISTS idx_clients_created_at ON clients (created_at)",
        "CREATE INDEX IF NOT EXISTS idx_clients_updated_at ON clients (updated_at)",
        "CREATE INDEX IF NOT EXISTS idx_clients_assigned_deleted ON clients (assigned_to, deleted_at)",
        "CREATE INDEX IF NOT EXISTS idx_clients_created_deleted ON clients (created_by, deleted_at)",
        "CREATE INDEX IF NOT EXISTS idx_notifications_user_read_created ON notifications (user_id, is_read, created_at)",
        "CREATE INDEX IF NOT EXISTS idx_notifications_fu_user_type ON notifications (follow_up_id, user_id, type)",
        "CREATE INDEX IF NOT EXISTS idx_activities_client_created ON activities (client_id, created_at)",
        "CREATE INDEX IF NOT EXISTS idx_whatsapp_logs_follow_up ON whatsapp_logs (follow_up_id)",
        "CREATE INDEX IF NOT EXISTS idx_petty_cash_tx_account_deleted_date ON petty_cash_transactions (account_id, deleted_at, tx_date, sort_order)",
        "CREATE INDEX IF NOT EXISTS idx_petty_cash_tx_deleted_date ON petty_cash_transactions (deleted_at, tx_date)",
    ]
    try:
        with engine.begin() as conn:
            for stmt in index_statements:
                conn.execute(text(stmt))
    except Exception as e:
        logging.warning("Index creation check error (ignored): %s", e)


_IS_VERCEL = bool(os.getenv("VERCEL"))
_schema_initialized = False


def _allow_schema_init() -> bool:
    """Allow idempotent schema creation/seeding on non-serverless startup."""
    return not _IS_VERCEL and engine.dialect.name in ("sqlite", "postgresql")


def _init_schema_once() -> None:
    global _schema_initialized
    if _schema_initialized or not _allow_schema_init():
        return
    Base.metadata.create_all(bind=engine)
    _migrate_notification_sent_column()
    _ensure_performance_indexes()
    _schema_initialized = True


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup — run idempotent schema init at most once and skip DDL/background loop on Vercel serverless
    if _allow_schema_init():
        _init_schema_once()
        db = SessionLocal()
        try:
            seed_branches(db)
            seed_statuses(db)
        finally:
            db.close()

    scheduler_task = None
    if not _IS_VERCEL:
        from app.services.scheduler import follow_up_scheduler_loop
        scheduler_task = asyncio.create_task(follow_up_scheduler_loop())

    yield

    # Shutdown — cancel the scheduler
    if scheduler_task is not None:
        scheduler_task.cancel()
        try:
            await scheduler_task
        except asyncio.CancelledError:
            pass


settings.validate_production_secrets()

app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description="Client & Business Lead Follow-up Management System API",
    docs_url="/api/docs",
    redoc_url="/api/redoc",
    openapi_url="/api/openapi.json",
    lifespan=lifespan,
)

# GZip compression for JSON responses (>= 500 bytes)
app.add_middleware(GZipMiddleware, minimum_size=500)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.BACKEND_CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


_http_logger = logging.getLogger("leadflow.http")


@app.middleware("http")
async def log_request_timing(request: Request, call_next):
    start = time.perf_counter()
    response = await call_next(request)
    duration_ms = (time.perf_counter() - start) * 1000.0
    _http_logger.info(
        "%s %s -> %d (%.2fms)",
        request.method,
        request.url.path,
        response.status_code,
        duration_ms,
    )
    return response


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logging.getLogger("leadflow").exception("Unhandled server error on %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=500,
        content={"detail": "An internal server error occurred. Please try again later."},
    )

# Routes
app.include_router(api_router)


@app.get("/", include_in_schema=False)
@app.get("/docs", include_in_schema=False)
def root():
    """Redirect root or /docs to Swagger UI documentation."""
    return RedirectResponse(url="/api/docs")


@app.get("/redoc", include_in_schema=False)
def redoc_redirect():
    """Redirect /redoc to /api/redoc."""
    return RedirectResponse(url="/api/redoc")


@app.get("/health", tags=["Health"])
def health_lightweight():
    """Lightweight health check with zero DB work."""
    return {"ok": True}


@app.get("/api/health", tags=["Health"])
def health_check():
    return {"status": "ok", "version": settings.APP_VERSION, "app": settings.APP_NAME}


@app.get("/api/health/db", tags=["Health"])
def database_readiness_check():
    """Verify active database connectivity with a read-only SELECT 1 check."""
    from sqlalchemy import text
    try:
        with SessionLocal() as db:
            db.execute(text("SELECT 1"))
        return {
            "status": "ready",
            "database": {
                "dialect": engine.dialect.name,
                "connected": True,
            },
        }
    except Exception as exc:
        logging.getLogger("leadflow").warning("Database readiness check failed: %s", type(exc).__name__)
        return JSONResponse(
            status_code=503,
            content={
                "status": "unavailable",
                "database": {
                    "dialect": engine.dialect.name,
                    "connected": False,
                },
            },
        )
