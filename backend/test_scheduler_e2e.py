"""
End-to-End Test for Automatic Follow-up Reminder Notification & Scheduler
"""
import sys
from datetime import datetime, date, time, timedelta
from fastapi.testclient import TestClient

from app.main import app
from app.db.session import SessionLocal
from app.models.follow_up import FollowUp, FollowUpStatus
from app.models.notification import Notification, NotificationType
from app.services.scheduler import process_due_follow_ups

client = TestClient(app)

def run_test():
    print("=== 1. Health check ===")
    res = client.get("/api/health")
    assert res.status_code == 200

    print("=== 2. Authenticating user ===")
    test_email = "reminder_test_user@leadflow.local"
    test_password = "Password123!"
    reg_data = {
        "name": "Jane Sales Manager",
        "email": test_email,
        "password": test_password,
    }
    client.post("/api/v1/auth/register", json=reg_data)

    res = client.post("/api/v1/auth/login", json={"email": test_email, "password": test_password})
    assert res.status_code == 200, f"Login failed: {res.text}"
    token = res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Get status list
    res = client.get("/api/v1/statuses")
    statuses = res.json()
    status_id = statuses[0]["id"]

    print("=== 3. Creating client with phone number ===")
    client_res = client.post(
        "/api/v1/clients",
        json={
            "name": "Acme Industrial Corp",
            "company": "Acme Corp",
            "email": "contact@acmeindustrial.com",
            "phone": "+1-800-555-0199",
            "priority": "urgent",
            "lead_source": "referral",
            "notes": "Follow-up required regarding product demo.",
            "status_id": status_id,
        },
        headers=headers,
    )
    assert client_res.status_code == 201, f"Failed to create client: {client_res.text}"
    client_data = client_res.json()
    client_id = client_data["id"]
    print(f"Client created: {client_data['name']} (ID: {client_id})")

    print("=== 4. Creating a follow-up scheduled for now (due) ===")
    now = datetime.now()
    due_date = now.strftime("%Y-%m-%d")
    due_time = (now - timedelta(minutes=2)).strftime("%H:%M:%S")

    fu_res = client.post(
        "/api/v1/follow-ups",
        json={
            "client_id": client_id,
            "title": "Discuss Product Demo Feedback",
            "follow_up_date": due_date,
            "follow_up_time": due_time,
            "notes": "Call client to discuss demo feedback and next steps.",
        },
        headers=headers,
    )
    assert fu_res.status_code == 201, f"Failed to create follow-up: {fu_res.text}"
    fu_data = fu_res.json()
    fu_id = fu_data["id"]
    print(f"Follow-up scheduled: '{fu_data['title']}' (ID: {fu_id}) at {due_date} {due_time}")

    print("=== 5. Running scheduler tick ===")
    db = SessionLocal()
    try:
        created_count = process_due_follow_ups(db)
        print(f"Scheduler created {created_count} notification(s).")
        assert created_count >= 1, f"Expected at least 1 notification, got {created_count}"
    finally:
        db.close()

    print("=== 6. Verifying in-app notification via API ===")
    notif_res = client.get("/api/v1/notifications", headers=headers)
    assert notif_res.status_code == 200, f"Failed to fetch notifications: {notif_res.text}"
    notifications = notif_res.json()
    assert len(notifications) > 0, "No notifications returned"
    
    target_notif = next((n for n in notifications if n.get("follow_up_id") == fu_id), None)
    assert target_notif is not None, "Reminder notification for scheduled follow-up not found"
    
    print("Notification details:")
    print("  Title:", target_notif["title"])
    print("  Client Name:", target_notif.get("client_name"))
    print("  Client Phone:", target_notif.get("client_phone"))
    print("  Follow-up Title:", target_notif.get("follow_up_title"))
    
    assert "Acme Industrial Corp" in target_notif["title"] or "Acme Industrial Corp" in target_notif["body"]
    assert "+1-800-555-0199" in (target_notif.get("client_phone") or "") or "+1-800-555-0199" in target_notif["body"]
    assert target_notif["is_read"] is False

    print("=== 7. Verifying duplicate prevention on subsequent scheduler runs ===")
    db = SessionLocal()
    try:
        second_run_count = process_due_follow_ups(db)
        print(f"Second scheduler run created {second_run_count} notifications.")
        assert second_run_count == 0, f"Expected 0 duplicate notifications, got {second_run_count}"
    finally:
        db.close()

    print("=== 8. Verifying completed / cancelled follow-ups are NOT notified ===")
    # Create another follow up and immediately complete it
    fu2_res = client.post(
        "/api/v1/follow-ups",
        json={
            "client_id": client_id,
            "title": "Already completed task",
            "follow_up_date": due_date,
            "follow_up_time": due_time,
            "notes": "Testing completed status exclusion",
        },
        headers=headers,
    )
    fu2_id = fu2_res.json()["id"]
    client.post(f"/api/v1/follow-ups/{fu2_id}/complete", json={}, headers=headers)

    db = SessionLocal()
    try:
        third_run_count = process_due_follow_ups(db)
        print(f"Scheduler run for completed follow-up created {third_run_count} notifications.")
        assert third_run_count == 0, f"Completed follow-up should not trigger notification"
    finally:
        db.close()

    print("=== 9. Testing mark notification as read ===")
    read_res = client.put(f"/api/v1/notifications/{target_notif['id']}/read", headers=headers)
    assert read_res.status_code == 200
    assert read_res.json()["is_read"] is True

    print("\n" + "=" * 50)
    print("ALL END-TO-END NOTIFICATION AUTOMATION TESTS PASSED!")
    print("=" * 50)

if __name__ == "__main__":
    run_test()
