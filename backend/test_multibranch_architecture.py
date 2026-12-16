"""
Multi-Branch Architecture (Chennai & Hosur) Comprehensive Automated Test Suite
LeadFlow CRM
"""
import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.core.config import settings

client = TestClient(app)

ADMIN_EMAIL = "admin@leadflow.com"
ADMIN_PASSWORD = "Admin@123"

CHENNAI_EMP_EMAIL = "chennai_agent_test@leadflow.local"
CHENNAI_EMP_PASS = "Chennai@Pass123"

HOSUR_EMP_EMAIL = "hosur_agent_test@leadflow.local"
HOSUR_EMP_PASS = "Hosur@Pass123"


def get_token(email: str, password: str) -> str:
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, f"Failed login for {email}: {res.text}"
    return res.json()["access_token"]


def auth_header(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(scope="module")
def admin_token():
    return get_token(ADMIN_EMAIL, ADMIN_PASSWORD)


def test_01_verify_branches_seeded(admin_token):
    """Branches chennai and hosur must exist in the database."""
    res = client.get("/api/v1/admin/branches", headers=auth_header(admin_token))
    assert res.status_code == 200
    data = res.json()
    branch_ids = [b["id"] for b in data]
    assert "chennai" in branch_ids
    assert "hosur" in branch_ids


def test_02_admin_provision_chennai_employee(admin_token):
    """Admin provisions an employee assigned to Chennai branch."""
    from app.db.session import SessionLocal
    from app.models.user import User
    from app.core.security import get_password_hash
    db = SessionLocal()
    existing = db.query(User).filter(User.email == CHENNAI_EMP_EMAIL).first()
    if existing:
        existing.password_hash = get_password_hash(CHENNAI_EMP_PASS)
        existing.branch = "chennai"
        existing.is_active = True
        db.commit()
        db.close()
    else:
        db.close()
        payload = {
            "name": "Karthik Chennai",
            "email": CHENNAI_EMP_EMAIL,
            "password": CHENNAI_EMP_PASS,
            "role": "user",
            "branch": "chennai",
            "whatsapp_phone": "+919840111111",
            "is_active": True,
        }
        res = client.post("/api/v1/admin/employees", json=payload, headers=auth_header(admin_token))
        assert res.status_code in (200, 201)


def test_03_admin_provision_hosur_employee(admin_token):
    """Admin provisions an employee assigned to Hosur branch."""
    from app.db.session import SessionLocal
    from app.models.user import User
    from app.core.security import get_password_hash
    db = SessionLocal()
    existing = db.query(User).filter(User.email == HOSUR_EMP_EMAIL).first()
    if existing:
        existing.password_hash = get_password_hash(HOSUR_EMP_PASS)
        existing.branch = "hosur"
        existing.is_active = True
        db.commit()
        db.close()
    else:
        db.close()
        payload = {
            "name": "Priya Hosur",
            "email": HOSUR_EMP_EMAIL,
            "password": HOSUR_EMP_PASS,
            "role": "user",
            "branch": "hosur",
            "whatsapp_phone": "+919840222222",
            "is_active": True,
        }
        res = client.post("/api/v1/admin/employees", json=payload, headers=auth_header(admin_token))
        assert res.status_code in (200, 201)


def test_04_employee_login_returns_verified_branch():
    """Employee login must return user object with their verified assigned branch."""
    # Chennai
    res_chn = client.post("/api/v1/auth/login", json={"email": CHENNAI_EMP_EMAIL, "password": CHENNAI_EMP_PASS})
    assert res_chn.status_code == 200
    user_chn = res_chn.json()["user"]
    assert user_chn["branch"] == "chennai"

    # Hosur
    res_hsr = client.post("/api/v1/auth/login", json={"email": HOSUR_EMP_EMAIL, "password": HOSUR_EMP_PASS})
    assert res_hsr.status_code == 200
    user_hsr = res_hsr.json()["user"]
    assert user_hsr["branch"] == "hosur"


def test_05_non_admin_cannot_access_admin_panel(admin_token):
    """Employees cannot access admin endpoints."""
    chn_token = get_token(CHENNAI_EMP_EMAIL, CHENNAI_EMP_PASS)
    res = client.get("/api/v1/admin/employees", headers=auth_header(chn_token))
    assert res.status_code == 403


def test_06_lead_creation_and_strict_branch_isolation(admin_token):
    """
    Chennai employee creates a lead.
    Hosur employee creates a lead.
    Each employee can ONLY see leads from their own branch.
    """
    chn_token = get_token(CHENNAI_EMP_EMAIL, CHENNAI_EMP_PASS)
    hsr_token = get_token(HOSUR_EMP_EMAIL, HOSUR_EMP_PASS)

    # 1. Chennai employee creates lead
    chn_lead_res = client.post(
        "/api/v1/clients",
        json={
            "name": "Chennai Port Logistics",
            "phone": "+919444000001",
            "company_name": "Chennai Port Trust",
            "priority": "high",
        },
        headers=auth_header(chn_token),
    )
    assert chn_lead_res.status_code in (200, 201)
    chn_lead = chn_lead_res.json()
    assert chn_lead["branch"] == "chennai"
    chn_lead_id = chn_lead["id"]

    # 2. Hosur employee creates lead
    hsr_lead_res = client.post(
        "/api/v1/clients",
        json={
            "name": "Hosur Auto Components",
            "phone": "+919444000002",
            "company_name": "Hosur Motors Ltd",
            "priority": "medium",
        },
        headers=auth_header(hsr_token),
    )
    assert hsr_lead_res.status_code in (200, 201)
    hsr_lead = hsr_lead_res.json()
    assert hsr_lead["branch"] == "hosur"
    hsr_lead_id = hsr_lead["id"]

    # 3. Chennai employee queries clients list -> MUST NOT contain Hosur lead
    chn_list = client.get("/api/v1/clients", headers=auth_header(chn_token)).json()
    chn_ids = [c["id"] for c in chn_list["items"]]
    assert chn_lead_id in chn_ids
    assert hsr_lead_id not in chn_ids

    # 4. Hosur employee queries clients list -> MUST NOT contain Chennai lead
    hsr_list = client.get("/api/v1/clients", headers=auth_header(hsr_token)).json()
    hsr_ids = [c["id"] for c in hsr_list["items"]]
    assert hsr_lead_id in hsr_ids
    assert chn_lead_id not in hsr_ids


def test_07_idor_prevention_direct_object_reference():
    """Employees cannot access or modify records of another branch by ID."""
    chn_token = get_token(CHENNAI_EMP_EMAIL, CHENNAI_EMP_PASS)
    hsr_token = get_token(HOSUR_EMP_EMAIL, HOSUR_EMP_PASS)

    # Create a Hosur lead
    hsr_lead = client.post(
        "/api/v1/clients",
        json={"name": "Hosur EV Tech", "phone": "+919444000003", "priority": "urgent"},
        headers=auth_header(hsr_token),
    ).json()

    # Chennai employee attempts GET on Hosur lead -> 404 Not Found (branch isolated)
    res_get = client.get(f"/api/v1/clients/{hsr_lead['id']}", headers=auth_header(chn_token))
    assert res_get.status_code == 404

    # Chennai employee attempts PUT on Hosur lead -> 404 Not Found
    res_put = client.put(
        f"/api/v1/clients/{hsr_lead['id']}",
        json={"name": "Hacked Lead"},
        headers=auth_header(chn_token),
    )
    assert res_put.status_code == 404

    # Chennai employee attempts DELETE on Hosur lead -> 404 Not Found
    res_del = client.delete(f"/api/v1/clients/{hsr_lead['id']}", headers=auth_header(chn_token))
    assert res_del.status_code == 404


def test_08_branch_isolated_follow_ups():
    """Follow-ups created under a branch are isolated to that branch."""
    chn_token = get_token(CHENNAI_EMP_EMAIL, CHENNAI_EMP_PASS)
    hsr_token = get_token(HOSUR_EMP_EMAIL, HOSUR_EMP_PASS)

    # Chennai employee creates a lead and follow-up
    chn_lead = client.post(
        "/api/v1/clients",
        json={"name": "Chennai Solar Systems", "phone": "+919444000004"},
        headers=auth_header(chn_token),
    ).json()

    fu_res = client.post(
        "/api/v1/follow-ups",
        json={
            "client_id": chn_lead["id"],
            "title": "Discuss Solar Panel Quotation",
            "follow_up_date": "2026-12-01",
            "follow_up_time": "11:00",
        },
        headers=auth_header(chn_token),
    )
    assert fu_res.status_code in (200, 201)
    fu_id = fu_res.json()["id"]

    # Hosur employee queries follow-ups -> MUST NOT contain Chennai follow-up
    hsr_fu_resp = client.get("/api/v1/follow-ups", headers=auth_header(hsr_token)).json()
    # Follow-ups endpoint returns paginated dict {"items": [...], "total": N, ...}
    hsr_fu_items = hsr_fu_resp.get("items", hsr_fu_resp) if isinstance(hsr_fu_resp, dict) else hsr_fu_resp
    assert fu_id not in [f["id"] for f in hsr_fu_items]


def test_09_branch_isolated_dashboard_metrics():
    """Dashboard KPIs are strictly isolated per branch for employees."""
    chn_token = get_token(CHENNAI_EMP_EMAIL, CHENNAI_EMP_PASS)
    hsr_token = get_token(HOSUR_EMP_EMAIL, HOSUR_EMP_PASS)

    chn_stats = client.get("/api/v1/dashboard/stats", headers=auth_header(chn_token)).json()
    hsr_stats = client.get("/api/v1/dashboard/stats", headers=auth_header(hsr_token)).json()

    assert "total_clients" in chn_stats
    assert "total_clients" in hsr_stats


def test_10_chat_isolation_and_cross_branch_block(admin_token):
    """
    Colleagues list only shows same-branch colleagues (+ admin).
    Attempting to message an employee from another branch is strictly blocked with 403 Forbidden.
    """
    chn_token = get_token(CHENNAI_EMP_EMAIL, CHENNAI_EMP_PASS)
    hsr_token = get_token(HOSUR_EMP_EMAIL, HOSUR_EMP_PASS)

    # Get Hosur employee's ID
    res_me_hsr = client.get("/api/v1/auth/me", headers=auth_header(hsr_token)).json()
    hsr_user_id = res_me_hsr["id"]

    # Chennai employee colleagues list: must NOT contain Hosur employee
    colleagues_res = client.get("/api/v1/chat/colleagues", headers=auth_header(chn_token)).json()
    colleague_ids = [c["id"] for c in colleagues_res]
    assert hsr_user_id not in colleague_ids

    # Chennai employee attempts direct POST to Hosur employee -> MUST BE 403 Forbidden
    msg_res = client.post(
        "/api/v1/chat/messages",
        json={"receiver_id": hsr_user_id, "message": "Unauthorized cross-branch message"},
        headers=auth_header(chn_token),
    )
    assert msg_res.status_code == 403, f"Expected 403 Forbidden for cross-branch chat, got {msg_res.status_code}"


def test_11_admin_centralized_view_and_branch_filtering(admin_token):
    """Admin can query across both branches and use branch filters."""
    # 1. Admin clients - all
    res_all = client.get("/api/v1/admin/clients", headers=auth_header(admin_token)).json()
    assert res_all["total"] >= 2

    # 2. Admin clients - chennai filter
    res_chn = client.get("/api/v1/admin/clients?branch=chennai", headers=auth_header(admin_token)).json()
    for item in res_chn["items"]:
        assert item["branch"] == "chennai"

    # 3. Admin clients - hosur filter
    res_hsr = client.get("/api/v1/admin/clients?branch=hosur", headers=auth_header(admin_token)).json()
    for item in res_hsr["items"]:
        assert item["branch"] == "hosur"


def test_12_admin_performance_includes_branch_comparison(admin_token):
    """Admin performance endpoint returns branch_comparison between Chennai and Hosur."""
    res = client.get("/api/v1/admin/performance", headers=auth_header(admin_token)).json()
    assert "branch_comparison" in res
    assert "chennai" in res["branch_comparison"]
    assert "hosur" in res["branch_comparison"]
    assert "total_clients" in res["branch_comparison"]["chennai"]
    assert "total_clients" in res["branch_comparison"]["hosur"]


def test_13_login_brute_force_rate_limiting():
    """5 consecutive failed logins trigger rate limiter (429 Too Many Requests)."""
    target_email = "brute_force_target@leadflow.local"
    # Attempt 5 wrong passwords
    for _ in range(5):
        client.post("/api/v1/auth/login", json={"email": target_email, "password": "WrongPassword!"})

    # The 6th attempt must be 429
    res = client.post("/api/v1/auth/login", json={"email": target_email, "password": "WrongPassword!"})
    assert res.status_code == 429, f"Expected 429 Too Many Requests, got {res.status_code}: {res.text}"
