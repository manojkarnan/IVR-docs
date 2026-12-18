import importlib.util
import os
from pathlib import Path
import sys
import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

# Configure deterministic test environment before importing app modules
os.environ.setdefault("SECRET_KEY", "test-secret-key-at-least-32-characters-long-123456")
os.environ.setdefault("DEBUG", "true")

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.dependencies import (  # noqa: E402
    ACCESS_COOKIE_NAME,
    CSRF_COOKIE_NAME,
    get_db,
)
from app.core.rate_limit import reset_rate_limits  # noqa: E402
from app.core.security import get_password_hash  # noqa: E402
from app.db.base import Base  # noqa: E402
from app.main import app  # noqa: E402
from app.models.branch import Branch  # noqa: E402
from app.models.status import Status  # noqa: E402
from app.models.user import User, UserRole  # noqa: E402


@pytest.fixture()
def client_ctx(tmp_path):
    db_file = tmp_path / "test_security.db"
    engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False},
    )

    @event.listens_for(engine, "connect")
    def _fk_on(dbapi_conn, _):
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.close()

    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    # Apply Alembic migration 002 on the temp SQLite DB so unique partial indexes & idempotency_key are active
    mig_path = BACKEND_DIR / "alembic" / "versions" / "002_client_uniqueness_idempotency_and_rls.py"
    spec = importlib.util.spec_from_file_location("mig002", mig_path)
    mig002 = importlib.util.module_from_spec(spec)
    assert spec and spec.loader
    spec.loader.exec_module(mig002)

    from alembic.migration import MigrationContext
    from alembic.operations import Operations

    with engine.begin() as conn:
        ctx = MigrationContext.configure(conn)
        with Operations.context(ctx):
            mig002.upgrade()

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    reset_rate_limits()

    db = TestingSessionLocal()
    try:
        db.add_all(
            [
                Branch(id="chennai", name="Chennai", code="CHN", is_active=True),
                Branch(id="hosur", name="Hosur", code="HSR", is_active=True),
                Branch(id="both", name="Both Branches", code="BOTH", is_active=True),
            ]
        )
        status_row = Status(
            id=uuid.uuid4(),
            name="Application Stages",
            slug="application_stages",
            color="#6366F1",
            order_index=1,
            is_system=True,
            category="client",
        )
        db.add(status_row)

        pwd_hash = get_password_hash("TestPass@123")
        users = {
            "admin": User(
                id=uuid.uuid4(),
                name="Admin User",
                email="admin@test.local",
                password_hash=pwd_hash,
                role=UserRole.admin,
                branch="chennai",
                is_active=True,
            ),
            "manager": User(
                id=uuid.uuid4(),
                name="Manager Chennai",
                email="manager@test.local",
                password_hash=pwd_hash,
                role=UserRole.manager,
                branch="chennai",
                is_active=True,
            ),
            "agent1": User(
                id=uuid.uuid4(),
                name="Agent One",
                email="agent1@test.local",
                password_hash=pwd_hash,
                role=UserRole.user,
                branch="chennai",
                is_active=True,
            ),
            "agent2": User(
                id=uuid.uuid4(),
                name="Agent Two",
                email="agent2@test.local",
                password_hash=pwd_hash,
                role=UserRole.user,
                branch="chennai",
                is_active=True,
            ),
            "viewer": User(
                id=uuid.uuid4(),
                name="Viewer Chennai",
                email="viewer@test.local",
                password_hash=pwd_hash,
                role=UserRole.viewer,
                branch="chennai",
                is_active=True,
            ),
        }
        db.add_all(users.values())
        db.commit()
    finally:
        db.close()

    with TestClient(app) as tc:
        yield tc

    app.dependency_overrides.clear()
    engine.dispose()


def _login_bearer(tc: TestClient, email: str, forwarded_ip: str) -> str:
    res = tc.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "TestPass@123"},
        headers={"X-Forwarded-For": forwarded_ip},
    )
    assert res.status_code == 200, res.text
    return res.json()["access_token"]


def test_no_token_returns_401(client_ctx: TestClient):
    assert client_ctx.get("/api/v1/clients").status_code == 401
    assert client_ctx.post("/api/v1/clients", json={"name": "Test", "phone": "9876543210"}).status_code == 401
    assert client_ctx.get("/api/v1/statuses").status_code == 401


def test_low_role_forbidden_actions_return_403(client_ctx: TestClient):
    agent_token = _login_bearer(client_ctx, "agent1@test.local", "10.0.0.1")
    viewer_token = _login_bearer(client_ctx, "viewer@test.local", "10.0.0.2")

    # Viewer cannot create a client -> 403
    res_viewer_create = client_ctx.post(
        "/api/v1/clients",
        json={"name": "Viewer Attempt", "phone": "9876543201"},
        headers={"Authorization": f"Bearer {viewer_token}"},
    )
    assert res_viewer_create.status_code == 403

    # Agent creates a client -> 201
    res_agent_create = client_ctx.post(
        "/api/v1/clients",
        json={"name": "Agent Client", "phone": "9876543202"},
        headers={"Authorization": f"Bearer {agent_token}"},
    )
    assert res_agent_create.status_code == 201, res_agent_create.text
    cid = res_agent_create.json()["id"]

    # Viewer cannot update or delete -> 403
    assert (
        client_ctx.put(
            f"/api/v1/clients/{cid}",
            json={"notes": "Nope"},
            headers={"Authorization": f"Bearer {viewer_token}"},
        ).status_code
        == 403
    )
    assert (
        client_ctx.delete(
            f"/api/v1/clients/{cid}",
            headers={"Authorization": f"Bearer {viewer_token}"},
        ).status_code
        == 403
    )

    # Agent cannot delete -> 403
    assert (
        client_ctx.delete(
            f"/api/v1/clients/{cid}",
            headers={"Authorization": f"Bearer {agent_token}"},
        ).status_code
        == 403
    )


def test_another_users_client_idor_returns_404(client_ctx: TestClient):
    agent1_token = _login_bearer(client_ctx, "agent1@test.local", "10.0.0.3")
    agent2_token = _login_bearer(client_ctx, "agent2@test.local", "10.0.0.4")
    manager_token = _login_bearer(client_ctx, "manager@test.local", "10.0.0.5")

    res = client_ctx.post(
        "/api/v1/clients",
        json={"name": "Private Client", "phone": "9876543203"},
        headers={"Authorization": f"Bearer {agent1_token}"},
    )
    assert res.status_code == 201
    cid = res.json()["id"]

    # Agent 2 in same branch gets 404 (no existence leak)
    assert (
        client_ctx.get(
            f"/api/v1/clients/{cid}",
            headers={"Authorization": f"Bearer {agent2_token}"},
        ).status_code
        == 404
    )
    assert (
        client_ctx.put(
            f"/api/v1/clients/{cid}",
            json={"notes": "IDOR edit"},
            headers={"Authorization": f"Bearer {agent2_token}"},
        ).status_code
        == 404
    )

    # Manager in same branch CAN read -> 200
    assert (
        client_ctx.get(
            f"/api/v1/clients/{cid}",
            headers={"Authorization": f"Bearer {manager_token}"},
        ).status_code
        == 200
    )


def test_mass_assignment_role_and_owner_rejected(client_ctx: TestClient):
    agent1_token = _login_bearer(client_ctx, "agent1@test.local", "10.0.0.6")
    foreign_owner = str(uuid.uuid4())

    res = client_ctx.post(
        "/api/v1/clients",
        json={
            "name": "Mass Assign Test",
            "phone": "9876543204",
            "role": "admin",
            "owner_id": foreign_owner,
            "workspace_id": "hosur",
        },
        headers={"Authorization": f"Bearer {agent1_token}"},
    )
    assert res.status_code == 422


def test_duplicate_phone_returns_409_and_idempotency_returns_single_record(client_ctx: TestClient):
    agent1_token = _login_bearer(client_ctx, "agent1@test.local", "10.0.0.7")
    idem_key = f"idem-{uuid.uuid4()}"

    r1 = client_ctx.post(
        "/api/v1/clients",
        json={
            "name": "தமிழ் வாடிக்கையாளர்",
            "phone": "098765-43205",
            "email": "  TAMIL.Client@Example.COM ",
        },
        headers={
            "Authorization": f"Bearer {agent1_token}",
            "Idempotency-Key": idem_key,
        },
    )
    assert r1.status_code == 201, r1.text
    body1 = r1.json()
    assert body1["phone"] == "+919876543205"
    assert body1["email"] == "tamil.client@example.com"
    assert body1["name"] == "தமிழ் வாடிக்கையாளர்"

    # Re-sending exact same Idempotency-Key returns same client id
    r_retry = client_ctx.post(
        "/api/v1/clients",
        json={
            "name": "தமிழ் வாடிக்கையாளர்",
            "phone": "+919876543205",
            "email": "tamil.client@example.com",
        },
        headers={
            "Authorization": f"Bearer {agent1_token}",
            "Idempotency-Key": idem_key,
        },
    )
    assert r_retry.status_code == 201
    assert r_retry.json()["id"] == body1["id"]

    # New create with duplicate normalized phone -> 409 Conflict
    r_dup = client_ctx.post(
        "/api/v1/clients",
        json={"name": "Duplicate Phone", "phone": "9876543205"},
        headers={"Authorization": f"Bearer {agent1_token}"},
    )
    assert r_dup.status_code == 409


def test_xss_payload_stored_as_plain_text_and_svg_blocked(client_ctx: TestClient):
    agent1_token = _login_bearer(client_ctx, "agent1@test.local", "10.0.0.8")
    xss_name = "<script>alert('xss')</script>"
    xss_notes = '<img src=x onerror="alert(1)">'

    res = client_ctx.post(
        "/api/v1/clients",
        json={"name": xss_name, "phone": "9876543206", "notes": xss_notes},
        headers={"Authorization": f"Bearer {agent1_token}"},
    )
    assert res.status_code == 201
    cid = res.json()["id"]

    fetched = client_ctx.get(
        f"/api/v1/clients/{cid}",
        headers={"Authorization": f"Bearer {agent1_token}"},
    )
    assert fetched.status_code == 200
    assert fetched.json()["name"] == xss_name
    assert fetched.json()["notes"] == xss_notes

    # SVG data URL injection must be rejected with 422
    svg_res = client_ctx.post(
        "/api/v1/clients",
        json={
            "name": "SVG Attack",
            "phone": "9876543207",
            "aadhaar_card": "data:image/svg+xml;base64,PHN2Zy8+",
        },
        headers={"Authorization": f"Bearer {agent1_token}"},
    )
    assert svg_res.status_code == 422


def test_login_rate_limit_6th_attempt_returns_429(client_ctx: TestClient):
    # 6th login attempt from same IP -> 429 with Retry-After
    for idx in range(5):
        r = client_ctx.post(
            "/api/v1/auth/login",
            json={"email": "agent1@test.local", "password": "TestPass@123"},
        )
        assert r.status_code == 200, f"attempt {idx} failed: {r.text}"

    r_limited = client_ctx.post(
        "/api/v1/auth/login",
        json={"email": "agent1@test.local", "password": "TestPass@123"},
    )
    assert r_limited.status_code == 429
    assert int(r_limited.headers.get("Retry-After", "0")) >= 1


def test_rate_limit_21_rapid_creates_return_429(client_ctx: TestClient):
    token = _login_bearer(client_ctx, "agent1@test.local", "10.99.99.2")
    for i in range(20):
        phone = f"9876500{100 + i}"
        cr = client_ctx.post(
            "/api/v1/clients",
            json={"name": f"Burst {i}", "phone": phone},
            headers={"Authorization": f"Bearer {token}"},
        )
        assert cr.status_code == 201, f"create {i} failed: {cr.text}"

    cr_21 = client_ctx.post(
        "/api/v1/clients",
        json={"name": "Burst 21", "phone": "9876500199"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert cr_21.status_code == 429
    assert int(cr_21.headers.get("Retry-After", "0")) >= 1


def test_httponly_cookie_auth_and_csrf_protection(client_ctx: TestClient):
    login_res = client_ctx.post(
        "/api/v1/auth/login",
        json={"email": "agent1@test.local", "password": "TestPass@123"},
        headers={"X-Forwarded-For": "10.88.88.1"},
    )
    assert login_res.status_code == 200
    assert ACCESS_COOKIE_NAME in login_res.cookies
    assert CSRF_COOKIE_NAME in login_res.cookies

    # Cookie-only mutation WITHOUT X-CSRF-Token -> 403 Forbidden
    no_csrf = client_ctx.post(
        "/api/v1/clients",
        json={"name": "Cookie No CSRF", "phone": "9876543288"},
    )
    assert no_csrf.status_code == 403

    # Cookie mutation WITH matching X-CSRF-Token -> 201 Created
    csrf_val = client_ctx.cookies.get(CSRF_COOKIE_NAME)
    with_csrf = client_ctx.post(
        "/api/v1/clients",
        json={"name": "Cookie With CSRF", "phone": "9876543289"},
        headers={"X-CSRF-Token": csrf_val},
    )
    assert with_csrf.status_code == 201
