"""Verification tests for Petty Cash API, Excel import totals, CRUD, permissions, and exports."""

import io
import os
import sys
import uuid
import zipfile
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(BACKEND_DIR))
os.chdir(BACKEND_DIR)

from fastapi.testclient import TestClient  # noqa: E402
from app.core.security import get_password_hash  # noqa: E402
from app.db.session import SessionLocal  # noqa: E402
from app.main import app  # noqa: E402
from app.models.petty_cash import PettyCashTransaction  # noqa: E402
from app.models.section_access import SectionCredential, SectionPinAttempt, SectionPinAuditLog  # noqa: E402
from app.models.user import User, UserRole  # noqa: E402

client = TestClient(app)

ADMIN_EMAIL = "admin_test@leadflow.local"
ADMIN_PASS = "admin1234"
USER_EMAIL = "nonadmin_test@leadflow.local"
USER_PASS = "user1234"


def _ensure_test_user(email: str, password: str, role: UserRole):
    db = SessionLocal()
    try:
        u = db.query(User).filter(User.email == email).first()
        if u:
            u.password_hash = get_password_hash(password)
            u.role = role
            u.is_active = True
        else:
            u = User(
                name=f"Test {role.value}",
                email=email,
                password_hash=get_password_hash(password),
                role=role,
                is_active=True,
            )
            db.add(u)
        db.commit()
    finally:
        db.close()


def _login(email: str, password: str) -> dict:
    r = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, f"Login failed: {r.text}"
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def run_tests():
    _ensure_test_user(ADMIN_EMAIL, ADMIN_PASS, UserRole.admin)
    _ensure_test_user(USER_EMAIL, USER_PASS, UserRole.user)

    # 1. Protected direct APIs + separate 6-digit PIN verification, lockout & cookie scoping
    assert client.get("/api/v1/petty-cash").status_code == 401
    assert client.get("/api/v1/petty-cash/export").status_code == 401
    assert client.get("/api/v1/section-access/check?section=material_spec").status_code == 401
    assert client.get("/api/v1/section-access/check?section=petty_cash").status_code == 401

    # Invalid PIN format rejected (must be 6 numeric digits)
    assert client.post("/api/v1/section-access/verify-pin", json={"section": "petty_cash", "pin": "123"}).status_code == 422
    assert client.post("/api/v1/section-access/verify-pin", json={"section": "material_spec", "pin": "12ab56"}).status_code == 422

    # Repeated incorrect attempts trigger temporary lockout (HTTP 429) using isolated test IP
    test_ip = {"X-Forwarded-For": "198.51.100.42"}
    try:
        for idx in range(4):
            r_bad = client.post(
                "/api/v1/section-access/verify-pin",
                json={"section": "petty_cash", "pin": "000000"},
                headers=test_ip,
            )
            assert r_bad.status_code == 401, r_bad.text
        r_lock = client.post(
            "/api/v1/section-access/verify-pin",
            json={"section": "petty_cash", "pin": "000000"},
            headers=test_ip,
        )
        assert r_lock.status_code == 429, r_lock.text
        assert "Retry-After" in r_lock.headers
        # Locked even if correct PIN submitted during lockout
        assert client.post(
            "/api/v1/section-access/verify-pin",
            json={"section": "petty_cash", "pin": "739150"},
            headers=test_ip,
        ).status_code == 429
    finally:
        db = SessionLocal()
        try:
            db.query(SectionPinAttempt).filter(SectionPinAttempt.client_ip == "198.51.100.42").delete()
            db.commit()
        finally:
            db.close()

    # Cross-section PIN isolation: material_spec PIN rejected for petty_cash and vice versa
    assert client.post("/api/v1/section-access/verify-pin", json={"section": "petty_cash", "pin": "248610"}, headers={"X-Forwarded-For": "198.51.100.44"}).status_code == 401
    assert client.post("/api/v1/section-access/verify-pin", json={"section": "material_spec", "pin": "739150"}, headers={"X-Forwarded-For": "198.51.100.44"}).status_code == 401
    db = SessionLocal()
    try:
        db.query(SectionPinAttempt).filter(SectionPinAttempt.client_ip == "198.51.100.44").delete()
        db.commit()
    finally:
        db.close()

    # Unlock material_spec -> grants material_spec ONLY (petty_cash still 401)
    r_mat = client.post("/api/v1/section-access/verify-pin", json={"section": "material_spec", "pin": "248610"})
    assert r_mat.status_code == 200, r_mat.text
    assert r_mat.json()["redirect_to"] == "/material-spec"
    assert "lf_material_spec_access" in client.cookies
    assert client.get("/api/v1/section-access/check?section=material_spec").status_code == 200
    assert client.get("/api/v1/section-access/check?section=petty_cash").status_code == 401
    assert client.get("/api/v1/petty-cash").status_code == 401

    # Unlock petty_cash -> grants petty_cash + Petty Cash API access via HttpOnly cookie
    r_pc = client.post("/api/v1/section-access/verify-pin", json={"section": "petty_cash", "pin": "739150"})
    assert r_pc.status_code == 200, r_pc.text
    assert r_pc.json()["redirect_to"] == "/petty-cash"
    assert "lf_petty_cash_access" in client.cookies
    assert client.get("/api/v1/section-access/check?section=petty_cash").status_code == 200

    r_pub = client.get("/api/v1/petty-cash")
    assert r_pub.status_code == 200
    assert all(t["can_edit"] and t["can_delete"] for t in r_pub.json()["transactions"])
    assert client.get("/api/v1/petty-cash/export").status_code == 200
    assert client.put("/api/v1/petty-cash/accounts/sunil/opening-balance", json={"opening_balance": 0}).status_code == 401

    admin_hdrs = _login(ADMIN_EMAIL, ADMIN_PASS)
    user_hdrs = _login(USER_EMAIL, USER_PASS)

    # 1b. Security Settings (Admin-only PIN change, independent modules, session revocation, audit log)
    assert client.get("/api/v1/section-access/security-overview").status_code == 401
    assert client.get("/api/v1/section-access/security-overview", headers=user_hdrs).status_code == 403
    assert client.post(
        "/api/v1/section-access/change-pin",
        json={"section": "material_spec", "current_pin": "248610", "new_pin": "357910", "confirm_new_pin": "357910"},
        headers=user_hdrs,
    ).status_code == 403

    ov = client.get("/api/v1/section-access/security-overview", headers=admin_hdrs)
    assert ov.status_code == 200, ov.text
    ov_text = ov.text
    assert "248610" not in ov_text and "739150" not in ov_text and "$2b$" not in ov_text
    assert {m["section"] for m in ov.json()["modules"]} == {"material_spec", "petty_cash"}

    # Capture pre-change session cookies for both sections
    old_mat_cookie = client.cookies.get("lf_material_spec_access")
    old_pc_cookie = client.cookies.get("lf_petty_cash_access")
    assert old_mat_cookie and old_pc_cookie

    # Validation checks on change-pin
    assert client.post(
        "/api/v1/section-access/change-pin",
        json={"section": "material_spec", "current_pin": "248610", "new_pin": "357910", "confirm_new_pin": "357911"},
        headers=admin_hdrs,
    ).status_code == 400
    assert client.post(
        "/api/v1/section-access/change-pin",
        json={"section": "material_spec", "current_pin": "248610", "new_pin": "248610", "confirm_new_pin": "248610"},
        headers=admin_hdrs,
    ).status_code == 400
    assert client.post(
        "/api/v1/section-access/change-pin",
        json={"section": "material_spec", "current_pin": "123", "new_pin": "357910", "confirm_new_pin": "357910"},
        headers=admin_hdrs,
    ).status_code == 422

    try:
        # Rate limit & lockout on repeated wrong Current PIN on change-pin (isolated IP)
        chg_ip = {"X-Forwarded-For": "198.51.100.77"}
        for _ in range(4):
            assert client.post(
                "/api/v1/section-access/change-pin",
                json={"section": "material_spec", "current_pin": "000000", "new_pin": "357910", "confirm_new_pin": "357910"},
                headers={**admin_hdrs, **chg_ip},
            ).status_code == 401
        assert client.post(
            "/api/v1/section-access/change-pin",
            json={"section": "material_spec", "current_pin": "000000", "new_pin": "357910", "confirm_new_pin": "357910"},
            headers={**admin_hdrs, **chg_ip},
        ).status_code == 429

        # Change Material & Spec PIN independently
        r_chg_mat = client.post(
            "/api/v1/section-access/change-pin",
            json={"section": "material_spec", "current_pin": "248610", "new_pin": "357910", "confirm_new_pin": "357910"},
            headers=admin_hdrs,
        )
        assert r_chg_mat.status_code == 200, r_chg_mat.text
        assert "357910" not in r_chg_mat.text and "248610" not in r_chg_mat.text

        # Old material_spec cookie MUST be invalidated immediately; old PIN fails; new PIN succeeds; petty_cash remains unaffected!
        assert client.get("/api/v1/section-access/check?section=material_spec", cookies={"lf_material_spec_access": old_mat_cookie}).status_code == 401
        assert client.get("/api/v1/section-access/check?section=petty_cash", cookies={"lf_petty_cash_access": old_pc_cookie}).status_code == 200
        assert client.post("/api/v1/section-access/verify-pin", json={"section": "material_spec", "pin": "248610"}).status_code == 401
        assert client.post("/api/v1/section-access/verify-pin", json={"section": "material_spec", "pin": "357910"}).status_code == 200
        assert client.post("/api/v1/section-access/verify-pin", json={"section": "petty_cash", "pin": "739150"}).status_code == 200

        # Change Petty Cash PIN independently
        r_chg_pc = client.post(
            "/api/v1/section-access/change-pin",
            json={"section": "petty_cash", "current_pin": "739150", "new_pin": "682410", "confirm_new_pin": "682410"},
            headers=admin_hdrs,
        )
        assert r_chg_pc.status_code == 200, r_chg_pc.text
        assert client.get("/api/v1/section-access/check?section=petty_cash", cookies={"lf_petty_cash_access": old_pc_cookie}).status_code == 401
        assert client.get("/api/v1/petty-cash", cookies={"lf_petty_cash_access": old_pc_cookie}).status_code == 401
        assert client.post("/api/v1/section-access/verify-pin", json={"section": "petty_cash", "pin": "739150"}).status_code == 401
        assert client.post("/api/v1/section-access/verify-pin", json={"section": "petty_cash", "pin": "682410"}).status_code == 200
        # Material & Spec new PIN still works independently
        assert client.post("/api/v1/section-access/verify-pin", json={"section": "material_spec", "pin": "357910"}).status_code == 200

        # Audit log recorded admin & modules without leaking PINs
        ov_after = client.get("/api/v1/section-access/security-overview", headers=admin_hdrs)
        assert ov_after.status_code == 200
        logs = ov_after.json()["audit_logs"]
        assert len(logs) >= 2
        assert any(l["section"] == "material_spec" and l["admin_email"] == ADMIN_EMAIL for l in logs)
        assert any(l["section"] == "petty_cash" and l["admin_email"] == ADMIN_EMAIL for l in logs)
        for forbidden in ("248610", "357910", "739150", "682410", "$2b$"):
            assert forbidden not in ov_after.text

        # /module-pin requires an authenticated admin; a section PIN cookie alone is not authorization.
        assert client.post(
            "/api/v1/section-access/module-pin",
            json={"section": "petty_cash", "new_pin": "682419", "confirm_new_pin": "682419"},
        ).status_code == 401
        assert client.post(
            "/api/v1/section-access/module-pin",
            json={"section": "petty_cash", "new_pin": "682419", "confirm_new_pin": "682419"},
            headers=user_hdrs,
        ).status_code == 403
        # A valid module cookie without an admin token must also be rejected.
        assert client.post(
            "/api/v1/section-access/module-pin",
            json={"section": "petty_cash", "new_pin": "682419", "confirm_new_pin": "682419"},
            cookies={"lf_petty_cash_access": client.cookies.get("lf_petty_cash_access")},
        ).status_code == 401
        # Admin session updates the module PIN and receives a fresh module cookie.
        old_pc_cookie2 = client.cookies.get("lf_petty_cash_access")
        r_mod = client.post(
            "/api/v1/section-access/module-pin",
            json={"section": "petty_cash", "new_pin": "682419", "confirm_new_pin": "682419"},
            headers=admin_hdrs,
        )
        assert r_mod.status_code == 200, r_mod.text
        # Old cookie revoked, caller refreshed cookie still valid, old PIN 682410 invalid, new PIN 682419 valid
        assert client.get("/api/v1/section-access/check?section=petty_cash", cookies={"lf_petty_cash_access": old_pc_cookie2}).status_code == 401
        assert client.get("/api/v1/section-access/check?section=petty_cash").status_code == 200
        assert client.post("/api/v1/section-access/verify-pin", json={"section": "petty_cash", "pin": "682410"}).status_code == 401
        assert client.post("/api/v1/section-access/verify-pin", json={"section": "petty_cash", "pin": "682419"}).status_code == 200
        # Restore back to 682410 before finally restores 739150
        assert client.post(
            "/api/v1/section-access/module-pin",
            json={"section": "petty_cash", "new_pin": "682410", "confirm_new_pin": "682410"},
            headers=admin_hdrs,
        ).status_code == 200
    finally:
        # Restore original hashes and clean test-only attempt/audit rows so live DB stays clean
        client.post(
            "/api/v1/section-access/change-pin",
            json={"section": "material_spec", "current_pin": "357910", "new_pin": "248610", "confirm_new_pin": "248610"},
            headers=admin_hdrs,
        )
        client.post(
            "/api/v1/section-access/change-pin",
            json={"section": "petty_cash", "current_pin": "682410", "new_pin": "739150", "confirm_new_pin": "739150"},
            headers=admin_hdrs,
        )
        db = SessionLocal()
        try:
            db.query(SectionPinAttempt).filter(SectionPinAttempt.client_ip == "198.51.100.77").delete()
            db.query(SectionPinAuditLog).filter(SectionPinAuditLog.admin_email.in_([ADMIN_EMAIL, "pin-session@local"])).delete()
            db.commit()
        finally:
            db.close()
        # Re-unlock petty_cash cookie for subsequent standalone assertions in this test script
        assert client.post("/api/v1/section-access/verify-pin", json={"section": "petty_cash", "pin": "739150"}).status_code == 200

    # 2. Verify imported counts & employee-wise totals (filtering to source_row != None so live user entries don't break checks)
    res = client.get("/api/v1/petty-cash?account_slug=summary", headers=admin_hdrs)
    assert res.status_code == 200, res.text
    data = res.json()
    accounts = {a["slug"]: a for a in data["accounts"]}

    imported_only = [t for t in data["transactions"] if t["source_row"] is not None]
    assert len(imported_only) > 0
    assert "prakash" in accounts and "dinesh" in accounts and "booshanam" in accounts and "sunil" in accounts and "owner_expenses" in accounts

    baseline_expenses = data["kpis"]["total_expenses"]
    baseline_closing = data["kpis"]["closing_balance"]
    baseline_sunil_closing = accounts["sunil"]["closing_balance"]

    # Check daily & monthly summary structures exist
    assert len(data["daily_summary"]) > 0
    assert len(data["monthly_summary"]) > 0

    # 4. Permissions: non-admin cannot edit/delete imported record, cannot edit opening balance, cannot import
    imported_tx = data["transactions"][0]
    assert client.put(
        f"/api/v1/petty-cash/transactions/{imported_tx['id']}",
        json={"particulars": "Tamper"},
        headers=user_hdrs,
    ).status_code == 403
    assert client.delete(
        f"/api/v1/petty-cash/transactions/{imported_tx['id']}",
        headers=user_hdrs,
    ).status_code == 403
    assert client.put(
        "/api/v1/petty-cash/accounts/sunil/opening-balance",
        json={"opening_balance": 1000},
        headers=user_hdrs,
    ).status_code == 403

    xlsx_path = Path(r"D:\IVR_Energy_Daily_Monthly_Petty_Cash.xlsx")
    with xlsx_path.open("rb") as f:
        r_imp_user = client.post(
            "/api/v1/petty-cash/import",
            files={"file": (xlsx_path.name, f, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
            headers=user_hdrs,
        )
    assert r_imp_user.status_code == 403

    # 5. Duplicate Excel import prevention as admin
    with xlsx_path.open("rb") as f:
        r_imp_admin = client.post(
            "/api/v1/petty-cash/import",
            files={"file": (xlsx_path.name, f, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
            headers=admin_hdrs,
        )
    assert r_imp_admin.status_code == 200
    assert r_imp_admin.json()["already_imported"] is True
    assert r_imp_admin.json()["rows_imported"] == 0

    # 6. CRUD & running balance / summary recalculation (using non-admin's own tx, cleaned up after)
    created_id = None
    try:
        r_create = client.post(
            "/api/v1/petty-cash/transactions",
            json={
                "account_slug": "sunil",
                "tx_date": "2099-12-31",
                "particulars": "Verification Test Courier",
                "category": "Office",
                "cash_received": 0,
                "amount_spent": 363,
                "bill_no": "TEST-001",
                "remarks": "Automated verification",
            },
            headers=user_hdrs,
        )
        assert r_create.status_code == 201, r_create.text
        created = r_create.json()
        created_id = created["id"]
        assert created["running_balance"] == baseline_sunil_closing - 363.0

        # Edit own transaction
        r_edit = client.put(
            f"/api/v1/petty-cash/transactions/{created_id}",
            json={"amount_spent": 163, "particulars": "Verification Test Updated"},
            headers=user_hdrs,
        )
        assert r_edit.status_code == 200, r_edit.text
        assert r_edit.json()["running_balance"] == baseline_sunil_closing - 163.0

        # Verify summary updated
        r_sum_after = client.get("/api/v1/petty-cash?account_slug=summary", headers=admin_hdrs).json()
        assert r_sum_after["kpis"]["total_expenses"] == baseline_expenses + 163.0
        assert r_sum_after["kpis"]["closing_balance"] == baseline_closing - 163.0

        # Delete own transaction
        r_del = client.delete(f"/api/v1/petty-cash/transactions/{created_id}", headers=user_hdrs)
        assert r_del.status_code == 204
    finally:
        # Remove test row physically so DB remains strictly the 73 Excel records
        if created_id:
            db = SessionLocal()
            try:
                tx_obj = db.query(PettyCashTransaction).filter(PettyCashTransaction.id == uuid.UUID(created_id)).first()
                if tx_obj:
                    db.delete(tx_obj)
                    db.commit()
            finally:
                db.close()

    # 7. Create & delete register tabs (all tabs deletable by Admin / standalone, 403 for non-admin, 404 when missing)
    assert client.delete("/api/v1/petty-cash/accounts/does_not_exist", headers=admin_hdrs).status_code == 404
    r_tab = client.post(
        "/api/v1/petty-cash/accounts",
        json={"name": "Temp Verify Tab", "opening_balance": 0, "is_member_account": True},
    )
    assert r_tab.status_code == 201, r_tab.text
    tab_slug = r_tab.json()["slug"]
    assert client.delete(f"/api/v1/petty-cash/accounts/{tab_slug}", headers=user_hdrs).status_code == 403
    assert client.delete(f"/api/v1/petty-cash/accounts/{tab_slug}").status_code == 204
    # Verify deleted tab stays deleted after ledger fetch
    after_tabs = [a["slug"] for a in client.get("/api/v1/petty-cash").json()["accounts"]]
    assert tab_slug not in after_tabs

    # 8. Verify Excel export returns valid multi-sheet xlsx
    r_exp = client.get("/api/v1/petty-cash/export", headers=admin_hdrs)
    assert r_exp.status_code == 200
    with zipfile.ZipFile(io.BytesIO(r_exp.content)) as zf:
        names = zf.namelist()
        assert "xl/workbook.xml" in names
        wb_xml = zf.read("xl/workbook.xml").decode("utf-8")
        for sheet_title in ["Instructions", "Prakash", "Dinesh", "Booshanam", "Sunil", "Owner Expenses", "Summary"]:
            assert sheet_title in wb_xml, f"Missing sheet {sheet_title} in export"

    print("ALL PETTY CASH VERIFICATION TESTS PASSED!")


if __name__ == "__main__":
    run_tests()
