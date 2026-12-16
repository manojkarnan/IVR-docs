"""
Admin API smoke tests — verifies all admin endpoints are registered,
accessible with admin credentials, and blocked for non-admin users.
"""

from fastapi.testclient import TestClient
from app.main import app
from app.db.session import SessionLocal
from app.models.user import User, UserRole
from app.core.security import get_password_hash
import uuid

client = TestClient(app)

ADMIN_EMAIL = "admin_test@leadflow.local"
ADMIN_PASSWORD = "admin1234"
USER_EMAIL = "nonadmin_test@leadflow.local"
USER_PASSWORD = "user1234"


def _get_or_create_user(email: str, password: str, role: UserRole) -> str:
    """Create test user if not exists, return their ID."""
    db = SessionLocal()
    try:
        existing = db.query(User).filter(User.email == email).first()
        if existing:
            existing.password_hash = get_password_hash(password)
            existing.role = role
            existing.is_active = True
            db.commit()
            return str(existing.id)
        user = User(
            name=f"Test {role.value}",
            email=email,
            password_hash=get_password_hash(password),
            role=role,
            is_active=True,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        return str(user.id)
    finally:
        db.close()


def _login(email: str, password: str) -> str:
    """Login and return the access token."""
    resp = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, f"Login failed for {email}: {resp.text}"
    return resp.json()["access_token"]


def _auth_header(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


# ─── Setup ────────────────────────────────────────────────────────────────────

admin_id = _get_or_create_user(ADMIN_EMAIL, ADMIN_PASSWORD, UserRole.admin)
user_id  = _get_or_create_user(USER_EMAIL, USER_PASSWORD, UserRole.user)

admin_token = _login(ADMIN_EMAIL, ADMIN_PASSWORD)
user_token  = _login(USER_EMAIL, USER_PASSWORD)

# ─── Tests ────────────────────────────────────────────────────────────────────

def test_admin_list_employees():
    print("\n=== 1. List employees (admin) ===")
    resp = client.get("/api/v1/admin/employees", headers=_auth_header(admin_token))
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert isinstance(data, list)
    print(f"  Found {len(data)} active employee(s).")


def test_admin_list_all_employees():
    print("\n=== 2. List ALL employees including inactive ===")
    resp = client.get("/api/v1/admin/employees/all", headers=_auth_header(admin_token))
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert isinstance(data, list)
    print(f"  Found {len(data)} total employee(s).")


def test_admin_create_employee():
    print("\n=== 3. Create new employee via admin API ===")
    unique_email = f"newstaff_{uuid.uuid4().hex[:6]}@test.com"
    unique_phone = f"+919{uuid.uuid4().int % 1000000000:09d}"
    payload = {
        "name": "New Staff Member",
        "email": unique_email,
        "password": "staffpass123",
        "whatsapp_phone": unique_phone,
        "role": "user",
        "is_active": True,
    }
    resp = client.post("/api/v1/admin/employees", json=payload, headers=_auth_header(admin_token))
    assert resp.status_code == 201, resp.text
    data = resp.json()
    assert data["email"] == unique_email
    assert data["whatsapp_phone"] == unique_phone
    print(f"  Employee created: {data['name']} ({data['email']})")
    return data["id"]


def test_admin_update_employee():
    print("\n=== 4. Update employee details ===")
    # Create one first
    unique_email = f"upd_staff_{uuid.uuid4().hex[:6]}@test.com"
    payload = {
        "name": "Staff To Update",
        "email": unique_email,
        "password": "staffpass123",
        "role": "user",
    }
    create_resp = client.post("/api/v1/admin/employees", json=payload, headers=_auth_header(admin_token))
    assert create_resp.status_code == 201
    emp_id = create_resp.json()["id"]

    # Now update
    unique_phone = f"+918{uuid.uuid4().int % 1000000000:09d}"
    upd = {"name": "Updated Staff Name", "whatsapp_phone": unique_phone, "is_active": False}
    resp = client.put(f"/api/v1/admin/employees/{emp_id}", json=upd, headers=_auth_header(admin_token))
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["name"] == "Updated Staff Name"
    assert data["whatsapp_phone"] == unique_phone
    assert data["is_active"] == False
    print(f"  Employee updated: {data['name']}, active={data['is_active']}")


def test_admin_duplicate_email_rejected():
    print("\n=== 5. Duplicate email rejected ===")
    payload = {
        "name": "Dupe Test",
        "email": ADMIN_EMAIL,  # already exists
        "password": "staffpass123",
        "role": "user",
    }
    resp = client.post("/api/v1/admin/employees", json=payload, headers=_auth_header(admin_token))
    assert resp.status_code == 400
    assert "email" in resp.json()["detail"].lower() or "account" in resp.json()["detail"].lower()
    print(f"  Correctly rejected duplicate: {resp.json()['detail']}")


def test_admin_follow_ups_list():
    print("\n=== 6. Admin follow-ups list ===")
    resp = client.get("/api/v1/admin/follow-ups", headers=_auth_header(admin_token))
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert isinstance(data, list)
    print(f"  Found {len(data)} follow-up(s).")


def test_admin_performance():
    print("\n=== 7. Employee performance endpoint ===")
    resp = client.get("/api/v1/admin/performance", headers=_auth_header(admin_token))
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert "employees" in data
    assert "summary" in data
    assert "total_employees" in data["summary"]
    print(f"  Performance data for {data['summary']['total_employees']} employee(s).")
    print(f"  Summary: {data['summary']}")


def test_admin_whatsapp_status():
    print("\n=== 8. WhatsApp config status ===")
    resp = client.get("/api/v1/admin/whatsapp/status", headers=_auth_header(admin_token))
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert "enabled" in data
    assert "provider_configured" in data
    assert "message" in data
    print(f"  WhatsApp enabled={data['enabled']}, configured={data['provider_configured']}")
    print(f"  Message: {data['message']}")


def test_admin_whatsapp_logs():
    print("\n=== 9. WhatsApp logs endpoint ===")
    resp = client.get("/api/v1/admin/whatsapp/logs", headers=_auth_header(admin_token))
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert isinstance(data, list)
    print(f"  Found {len(data)} WhatsApp log(s).")


def test_admin_clients_list_and_assign():
    print("\n=== 10. Admin clients list & assignment ===")
    resp = client.get("/api/v1/admin/clients?limit=10", headers=_auth_header(admin_token))
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert "items" in data
    assert "total" in data
    assert isinstance(data["items"], list)
    print(f"  Found {data['total']} client(s), page items: {len(data['items'])}")

    if len(data["items"]) > 0:
        target_client = data["items"][0]
        client_id = target_client["id"]
        # Assign to user_id
        assign_resp = client.put(
            f"/api/v1/admin/clients/{client_id}/assign",
            json={"employee_id": user_id},
            headers=_auth_header(admin_token),
        )
        assert assign_resp.status_code == 200, assign_resp.text
        assign_data = assign_resp.json()
        assert assign_data["assigned_to"] == str(user_id)
        print(f"  Client {client_id} successfully assigned to employee {user_id}")


def test_non_admin_blocked():
    print("\n=== 11. Non-admin user blocked from admin endpoints ===")
    endpoints = [
        "/api/v1/admin/employees",
        "/api/v1/admin/clients",
        "/api/v1/admin/follow-ups",
        "/api/v1/admin/performance",
        "/api/v1/admin/whatsapp/status",
    ]
    for ep in endpoints:
        resp = client.get(ep, headers=_auth_header(user_token))
        assert resp.status_code == 403, f"Expected 403 for non-admin at {ep}, got {resp.status_code}"
        print(f"  {ep} -> 403 Forbidden OK")


def test_unauthenticated_blocked():
    print("\n=== 12. Unauthenticated requests blocked ===")
    resp = client.get("/api/v1/admin/employees")
    assert resp.status_code == 401
    print(f"  /admin/employees -> 401 Unauthorized OK")


# ─── Run all ──────────────────────────────────────────────────────────────────

if __name__ == "__main__":
    tests = [
        test_admin_list_employees,
        test_admin_list_all_employees,
        test_admin_create_employee,
        test_admin_update_employee,
        test_admin_duplicate_email_rejected,
        test_admin_follow_ups_list,
        test_admin_performance,
        test_admin_whatsapp_status,
        test_admin_whatsapp_logs,
        test_admin_clients_list_and_assign,
        test_non_admin_blocked,
        test_unauthenticated_blocked,
    ]

    passed = 0
    failed = 0
    for t in tests:
        try:
            t()
            passed += 1
        except Exception as e:
            print(f"  FAILED: {e}")
            failed += 1

    print("\n" + "=" * 50)
    print(f"ADMIN API TESTS: {passed} passed, {failed} failed")
    if failed == 0:
        print("ALL ADMIN TESTS PASSED!")
    print("=" * 50)

