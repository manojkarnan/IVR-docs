import requests

BASE = 'http://127.0.0.1:8000/api/v1'

print("=== 1. VERIFYING RBAC: Non-admin & Unauthenticated ===")
# Test unauthenticated
r_unauth = requests.get(f"{BASE}/admin/employees")
print(f"Unauthenticated access: status_code={r_unauth.status_code} (Expected 401)")
assert r_unauth.status_code == 401

# Test standard user
r_user_login = requests.post(f"{BASE}/auth/login", json={"email": "architect_test@leadflow.local", "password": "SecurePassword123!"})
assert r_user_login.status_code == 200, f"User login failed: {r_user_login.text}"
user_token = r_user_login.json()["access_token"]
user_headers = {"Authorization": f"Bearer {user_token}"}

endpoints = ["/admin/employees", "/admin/clients", "/admin/follow-ups", "/admin/performance", "/admin/whatsapp/status", "/admin/whatsapp/logs"]
for ep in endpoints:
    r = requests.get(f"{BASE}{ep}", headers=user_headers)
    print(f"Standard user at {ep}: status_code={r.status_code} (Expected 403)")
    assert r.status_code == 403

print("\n=== 2. ADMIN AUTHENTICATION ===")
r_admin_login = requests.post(f"{BASE}/auth/login", json={"email": "admin_test@leadflow.local", "password": "admin1234"})
assert r_admin_login.status_code == 200, f"Admin login failed: {r_admin_login.text}"
admin_token = r_admin_login.json()["access_token"]
admin_headers = {"Authorization": f"Bearer {admin_token}"}
print("Admin authenticated successfully.")

print("\n=== 3. EMPLOYEE LIST & WHATSAPP NUMBERS ===")
r_emp = requests.get(f"{BASE}/admin/employees", headers=admin_headers)
assert r_emp.status_code == 200
employees = r_emp.json()
print(f"Active employees count: {len(employees)}")
for i, emp in enumerate(employees[:8]):
    print(f"  [{i+1}] {emp['name']} | Email: {emp['email']} | Phone: {emp.get('whatsapp_phone') or 'None'} | Role: {emp['role']} | Clients: {emp.get('total_clients', 0)} | Follow-ups: {emp.get('total_follow_ups', 0)}")

r_emp_all = requests.get(f"{BASE}/admin/employees/all", headers=admin_headers)
assert r_emp_all.status_code == 200
all_employees = r_emp_all.json()
print(f"Total employees (including inactive): {len(all_employees)}")

print("\n=== 4. CLIENT ASSIGNMENTS ===")
r_clients = requests.get(f"{BASE}/admin/clients?limit=100", headers=admin_headers)
assert r_clients.status_code == 200
clients_data = r_clients.json()
items = clients_data.get("items", [])
total_clients = clients_data.get("total", len(items))
assigned = [c for c in items if c.get("assigned_to")]
unassigned = [c for c in items if not c.get("assigned_to")]
print(f"Total clients: {total_clients}")
print(f"Assigned clients: {len(assigned)}")
print(f"Unassigned clients: {len(unassigned)}")
if assigned:
    c = assigned[0]
    print(f"Sample assigned client: '{c['name']}' (Company: {c.get('company_name') or 'N/A'}) -> Assigned to: '{c.get('assigned_employee_name')}'")
if unassigned:
    c = unassigned[0]
    print(f"Sample unassigned client: '{c['name']}' (Company: {c.get('company_name') or 'N/A'}, Status: {c.get('current_status', {}).get('name') if c.get('current_status') else 'None'})")

print("\n=== 5. FOLLOW-UP REMINDERS ===")
r_fu = requests.get(f"{BASE}/admin/follow-ups", headers=admin_headers)
assert r_fu.status_code == 200
follow_ups = r_fu.json()
print(f"Total follow-ups: {len(follow_ups)}")
statuses_count = {}
wa_count = {}
for fu in follow_ups:
    s = fu.get("status", "unknown")
    statuses_count[s] = statuses_count.get(s, 0) + 1
    w = fu.get("whatsapp_status") or "none"
    wa_count[w] = wa_count.get(w, 0) + 1
print(f"Follow-up status breakdown: {statuses_count}")
print(f"WhatsApp status breakdown: {wa_count}")
if follow_ups:
    sample_fu = follow_ups[0]
    print(f"Sample follow-up: '{sample_fu.get('title')}' for client '{sample_fu.get('client_name')}' | Due: {sample_fu.get('follow_up_date')} {sample_fu.get('follow_up_time')} | Status: {sample_fu.get('status')} | WhatsApp Status: {sample_fu.get('whatsapp_status')}")

print("\n=== 6. EMPLOYEE PERFORMANCE METRICS ===")
r_perf = requests.get(f"{BASE}/admin/performance", headers=admin_headers)
assert r_perf.status_code == 200
perf_data = r_perf.json()
summary = perf_data.get("summary", {})
print(f"Performance Summary:")
for k, v in summary.items():
    print(f"  - {k}: {v}")
emp_perf = perf_data.get("employees", [])
print(f"Employee Performance list length: {len(emp_perf)}")
for ep in emp_perf[:6]:
    print(f"  {ep['employee_name']} ({ep['email']}): Total Clients={ep['total_clients']}, Completed FUs={ep['follow_ups_completed']}, Pending={ep['follow_ups_pending']}, Overdue={ep['follow_ups_overdue']}, Won={ep['clients_won']}")

print("\n=== 7. WHATSAPP CONFIGURATION & DEMO MODE ===")
r_wa_status = requests.get(f"{BASE}/admin/whatsapp/status", headers=admin_headers)
assert r_wa_status.status_code == 200
wa_status = r_wa_status.json()
print(f"WhatsApp Config Status: enabled={wa_status.get('enabled')}, provider_configured={wa_status.get('provider_configured')}")
print(f"Message: {wa_status.get('message')}")

r_wa_logs = requests.get(f"{BASE}/admin/whatsapp/logs", headers=admin_headers)
assert r_wa_logs.status_code == 200
wa_logs = r_wa_logs.json()
print(f"WhatsApp logs count: {len(wa_logs)}")
for log in wa_logs[:3]:
    print(f"  Log ID {log['id'][:8]}... | Recipient Phone: {log.get('recipient_phone') or 'None'} | Status: {log.get('status')} | Error: {log.get('error_message')}")

print("\n==================================================")
print("ALL LIVE CHECKS PASSED WITH 100% SUCCESS!")
print("==================================================")
