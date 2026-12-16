"""API endpoints for verifying 6-digit section PINs, Security Settings management, and audit logs."""

from typing import Any, Dict, Optional
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request, Response, status as http_status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.dependencies import get_current_active_admin, get_db
from app.models.user import User
from app.schemas.section_access import (
    CheckSectionName,
    PayrollLoginRequest,
    PayrollLoginResponse,
    PayrollPasswordChangeRequest,
    SectionAccessCheckResponse,
    SectionLogoutRequest,
    SectionModulePinResetRequest,
    SectionName,
    SectionPinChangeRequest,
    SectionPinChangeResponse,
    SectionPinUpdateRequest,
    SectionPinUpdateResponse,
    SectionPinVerifyRequest,
    SectionPinVerifyResponse,
    SecuritySettingsOverviewResponse,
)
from app.services import section_access_service, supabase_module_storage

router = APIRouter(prefix="/section-access", tags=["Section Access"])


@router.post("/verify-pin", response_model=SectionPinVerifyResponse)
def verify_section_pin(
    payload: SectionPinVerifyRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    """Verify a 6-digit PIN on the backend and issue an HttpOnly signed session cookie."""
    client_ip = section_access_service.extract_client_ip(request)
    token = section_access_service.verify_section_pin(
        db=db,
        section=payload.section,
        pin=payload.pin,
        client_ip=client_ip,
    )
    cookie_name = section_access_service.SECTION_COOKIE_NAMES[payload.section]
    response.set_cookie(
        key=cookie_name,
        value=token,
        max_age=settings.SECTION_ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        httponly=True,
        samesite="lax",
        secure=request.url.scheme == "https",
        path="/",
    )
    return SectionPinVerifyResponse(
        unlocked=True,
        section=payload.section,
        redirect_to=section_access_service.SECTION_ROUTES[payload.section],
    )


@router.post("/payroll-login", response_model=PayrollLoginResponse)
def payroll_login(
    payload: PayrollLoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    """Verify Payroll credentials on the server and issue an HttpOnly signed session cookie."""
    client_ip = section_access_service.extract_client_ip(request)
    token, label = section_access_service.verify_payroll_credentials(
        db=db,
        user_id=payload.user_id,
        password=payload.password,
        client_ip=client_ip,
    )
    cookie_name = section_access_service.SECTION_COOKIE_NAMES["payroll"]
    response.set_cookie(
        key=cookie_name,
        value=token,
        max_age=settings.SECTION_ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        httponly=True,
        samesite="lax",
        secure=request.url.scheme == "https",
        path="/",
    )
    return PayrollLoginResponse(
        unlocked=True,
        label=label,
        redirect_to=section_access_service.SECTION_ROUTES["payroll"],
    )


@router.post("/payroll-password")
def change_payroll_password(
    payload: PayrollPasswordChangeRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    """Change Payroll password for an authenticated Payroll session."""
    cookie_name = section_access_service.SECTION_COOKIE_NAMES["payroll"]
    token = request.cookies.get(cookie_name)
    if not section_access_service.verify_section_token(db, token, "payroll"):
        raise HTTPException(
            status_code=http_status.HTTP_401_UNAUTHORIZED,
            detail="Payroll authentication required.",
        )
    client_ip = section_access_service.extract_client_ip(request)
    section_access_service.change_payroll_password(
        db=db,
        current_password=payload.current_password,
        new_username=payload.new_username,
        new_password=payload.new_password,
        client_ip=client_ip,
    )
    return {"updated": True, "message": "Payroll username and password updated successfully."}


def _require_section_cookie(request: Request, db: Session, section: str) -> None:
    cookie_name = section_access_service.SECTION_COOKIE_NAMES[section]
    token = request.cookies.get(cookie_name)
    if not section_access_service.verify_section_token(db, token, section):
        raise HTTPException(
            status_code=http_status.HTTP_401_UNAUTHORIZED,
            detail=f"Authentication required for {section}.",
        )


@router.get("/payroll-storage")
def get_payroll_storage(request: Request, db: Session = Depends(get_db)):
    _require_section_cookie(request, db, "payroll")
    return {"items": supabase_module_storage.get_payroll_storage()}


@router.post("/payroll-storage")
def save_payroll_storage(
    request: Request,
    payload: Dict[str, Any] = Body(...),
    db: Session = Depends(get_db),
):
    _require_section_cookie(request, db, "payroll")
    items = payload.get("items") or {}
    if not isinstance(items, dict):
        raise HTTPException(status_code=http_status.HTTP_400_BAD_REQUEST, detail="Invalid storage payload.")
    supabase_module_storage.upsert_payroll_storage(items)
    return {"saved": len(items)}


@router.delete("/payroll-storage")
def clear_payroll_storage(request: Request, db: Session = Depends(get_db)):
    _require_section_cookie(request, db, "payroll")
    supabase_module_storage.clear_payroll_storage()
    return {"cleared": True}


@router.get("/material-spec-records")
def get_material_spec_records(request: Request, db: Session = Depends(get_db)):
    _require_section_cookie(request, db, "material_spec")
    return {"records": supabase_module_storage.list_material_spec_records()}


@router.post("/material-spec-records")
def save_material_spec_record(
    request: Request,
    payload: Dict[str, Any] = Body(...),
    db: Session = Depends(get_db),
):
    _require_section_cookie(request, db, "material_spec")
    supabase_module_storage.upsert_material_spec_record(payload)
    return {"saved": True}


@router.delete("/material-spec-records")
def delete_material_spec_records(request: Request, db: Session = Depends(get_db)):
    _require_section_cookie(request, db, "material_spec")
    supabase_module_storage.clear_material_spec_records()
    return {"cleared": True}


@router.get("/check", response_model=SectionAccessCheckResponse)
def check_section_access(
    request: Request,
    section: CheckSectionName = Query(...),
    db: Session = Depends(get_db),
):
    """Check whether the caller holds a valid, non-revoked HttpOnly cookie for the given section."""
    cookie_name = section_access_service.SECTION_COOKIE_NAMES[section]
    token = request.cookies.get(cookie_name)
    if not section_access_service.verify_section_token(db, token, section):
        raise HTTPException(
            status_code=http_status.HTTP_401_UNAUTHORIZED,
            detail=f"6-digit PIN verification required for {section}.",
        )
    return SectionAccessCheckResponse(authorized=True, section=section)


@router.post("/logout")
def clear_section_access(
    response: Response,
    payload: Optional[SectionLogoutRequest] = None,
):
    """Clear HttpOnly access cookies for one or all protected sections."""
    targets = (
        [payload.section]
        if payload and payload.section
        else list(section_access_service.SECTION_COOKIE_NAMES.keys())
    )
    for sec in targets:
        response.delete_cookie(
            key=section_access_service.SECTION_COOKIE_NAMES[sec],
            path="/",
            samesite="lax",
        )
    return {"cleared": targets}


@router.get("/security-overview", response_model=SecuritySettingsOverviewResponse)
def get_security_settings_overview(
    _admin: User = Depends(get_current_active_admin),
    db: Session = Depends(get_db),
):
    """Admin-only view of protected module status and PIN change audit trail."""
    return section_access_service.get_security_overview(db)


@router.post("/change-pin", response_model=SectionPinChangeResponse)
def change_section_pin(
    payload: SectionPinChangeRequest,
    request: Request,
    response: Response,
    admin: User = Depends(get_current_active_admin),
    db: Session = Depends(get_db),
):
    """Admin-only endpoint to verify Current PIN, set New 6-digit PIN, invalidate old sessions, and audit."""
    client_ip = section_access_service.extract_client_ip(request)
    cred = section_access_service.change_section_pin(
        db=db,
        section=payload.section,
        current_pin=payload.current_pin,
        new_pin=payload.new_pin,
        confirm_new_pin=payload.confirm_new_pin,
        admin=admin,
        client_ip=client_ip,
    )
    # Also delete caller's existing cookie for this module so browser must re-authenticate with the new PIN
    response.delete_cookie(
        key=section_access_service.SECTION_COOKIE_NAMES[payload.section],
        path="/",
        samesite="lax",
    )
    meta = section_access_service.SECTION_METADATA[payload.section]
    return SectionPinChangeResponse(
        updated=True,
        section=payload.section,
        module_label=meta["module_label"],
        updated_at=cred.updated_at,
        message=f"{meta['module_label']} PIN updated successfully. Existing unlock sessions have been invalidated.",
    )


@router.post("/module-pin", response_model=SectionPinChangeResponse)
def update_module_pin_inline(
    payload: SectionModulePinResetRequest,
    request: Request,
    response: Response,
    admin: User = Depends(get_current_active_admin),
    db: Session = Depends(get_db),
):
    """Allow authenticated administrators to update a module PIN and revoke old sessions."""
    cookie_name = section_access_service.SECTION_COOKIE_NAMES[payload.section]
    client_ip = section_access_service.extract_client_ip(request)
    cred, fresh_token = section_access_service.update_module_pin_from_session(
        db=db,
        section=payload.section,
        new_pin=payload.new_pin,
        confirm_new_pin=payload.confirm_new_pin,
        actor=admin,
        client_ip=client_ip,
    )
    # Keep current unlocked browser tab valid with the new version while invalidating all prior cookies
    response.set_cookie(
        key=cookie_name,
        value=fresh_token,
        max_age=settings.SECTION_ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        httponly=True,
        samesite="lax",
        secure=request.url.scheme == "https",
        path="/",
    )
    meta = section_access_service.SECTION_METADATA[payload.section]
    return SectionPinChangeResponse(
        updated=True,
        section=payload.section,
        module_label=meta["module_label"],
        updated_at=cred.updated_at,
        message=f"{meta['module_label']} PIN updated successfully.",
    )


@router.put("/pin", response_model=SectionPinUpdateResponse)
def rotate_section_pin(
    payload: SectionPinUpdateRequest,
    _admin: User = Depends(get_current_active_admin),
    db: Session = Depends(get_db),
):
    """Allow CRM Admins to update a section's 6-digit PIN directly (backwards-compatible)."""
    section_access_service.update_section_pin(db, payload.section, payload.new_pin)
    return SectionPinUpdateResponse(
        updated=True,
        section=payload.section,
        message=f"Updated 6-digit PIN for '{payload.section}'.",
    )
