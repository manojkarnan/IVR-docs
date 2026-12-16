"""
End-to-end smoke test for LeadFlow Backend API
"""
import sys
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

def test_flow():
    print("1. Checking health endpoint...")
    res = client.get("/api/health")
    assert res.status_code == 200, f"Health check failed: {res.text}"
    print("Health OK:", res.json())

    print("2. Checking statuses seed...")
    res = client.get("/api/v1/statuses")
    assert res.status_code == 200, f"Statuses failed: {res.text}"
    statuses = res.json()
    assert len(statuses) >= 10, f"Expected at least 10 statuses, got {len(statuses)}"
    print(f"Statuses OK: {len(statuses)} statuses loaded")

    print("3. Verifying public registration disabled...")
    test_email = "architect_test@leadflow.local"
    test_password = "SecurePassword123!"
    reg_data = {
        "name": "Senior Architect",
        "email": test_email,
        "password": test_password,
    }
    res = client.post("/api/v1/auth/register", json=reg_data)
    assert res.status_code == 403, f"Expected 403 Forbidden for public registration: {res.text}"
    print("Public registration correctly blocked with 403 Forbidden.")

    print("4. Logging in as Admin...")
    login_data = {
        "email": "admin@leadflow.com",
        "password": "Admin@123"
    }
    res = client.post("/api/v1/auth/login", json=login_data)
    assert res.status_code == 200, f"Login failed: {res.text}"
    token_data = res.json()
    access_token = token_data["access_token"]
    headers = {"Authorization": f"Bearer {access_token}"}
    print("Login OK. JWT token obtained.")

    print("5. Getting current user profile (/me)...")
    res = client.get("/api/v1/auth/me", headers=headers)
    assert res.status_code == 200, f"Me failed: {res.text}"
    user_info = res.json()
    print("User info OK:", user_info["email"], user_info["name"])

    print("6. Creating a lead/client...")
    client_payload = {
        "name": "Sarah Connor",
        "company": "Cyberdyne Corp",
        "email": "sarah@cyberdyne.io",
        "phone": "+1-555-0199",
        "priority": "high",
        "lead_source": "referral",
        "notes": "Interested in automated CRM workflow",
        "status_id": statuses[0]["id"]
    }
    res = client.post("/api/v1/clients", json=client_payload, headers=headers)
    assert res.status_code == 201, f"Create client failed: {res.text}"
    created_client = res.json()
    client_id = created_client["id"]
    print(f"Client created successfully: ID {client_id}, Name: {created_client['name']}")

    print("7. Scheduling a follow-up...")
    follow_up_payload = {
        "client_id": client_id,
        "title": "Review enterprise pricing",
        "follow_up_date": "2026-10-15",
        "follow_up_time": "14:30:00",
        "notes": "Follow-up phone call to review enterprise pricing proposals"
    }
    res = client.post("/api/v1/follow-ups", json=follow_up_payload, headers=headers)
    assert res.status_code == 201, f"Create follow-up failed: {res.text}"
    follow_up = res.json()
    print("Follow-up created successfully: ID", follow_up["id"])

    print("8. Updating client status...")
    status_change_payload = {
        "status_id": statuses[2]["id"],
        "note": "Client confirmed interest after presentation"
    }
    res = client.put(f"/api/v1/clients/{client_id}/status", json=status_change_payload, headers=headers)
    assert res.status_code == 200, f"Status update failed: {res.text}"
    print("Status updated successfully.")

    print("9. Fetching dashboard stats...")
    res = client.get("/api/v1/dashboard/stats", headers=headers)
    assert res.status_code == 200, f"Dashboard stats failed: {res.text}"
    stats = res.json()
    print("Dashboard stats OK:", stats)

    print("10. Fetching dashboard today follow-ups...")
    res = client.get("/api/v1/dashboard/today", headers=headers)
    assert res.status_code == 200, f"Dashboard today failed: {res.text}"
    print("Dashboard today OK.")

    print("\n==========================================")
    print("ALL 10 API SMOKE TESTS PASSED CLEANLY!")
    print("==========================================")

if __name__ == "__main__":
    test_flow()
