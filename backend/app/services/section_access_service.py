"""Backend PIN verification, bcrypt hashing, rate limiting, token versioning, and audit logging."""

import json
import re
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional, Tuple

from fastapi import HTTPException, Request, status as http_status
import jwt
from jwt.exceptions import PyJWTError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import get_password_hash, verify_password
from app.models.section_access import SectionCredential, SectionPinAttempt, SectionPinAuditLog
from app.models.user import User
from app.schemas.section_access import (
    SectionModuleSummaryOut,
    SectionPinAuditLogOut,
    SecuritySettingsOverviewResponse,
)

SECTION_ROUTES: Dict[str, str] = {
    "material_spec": "/material-spec",
    "petty_cash": "/petty-cash",
    "payroll": "/payroll/index.html",
}

SECTION_METADATA: Dict[str, Dict[str, str]] = {
    "material_spec": {
        "module_label": "Material & Specification Record",
        "route_path": "/material-spec",
        "description": "Protects access to the Material & Specification Record generator and records.",
    },
    "petty_cash": {
        "module_label": "Petty Cash",
        "route_path": "/petty-cash",
        "description": "Protects access to the IVR Energy daily and monthly Petty Cash registers.",
    },
}

SECTION_COOKIE_NAMES: Dict[str, str] = {
    "material_spec": "lf_material_spec_access",
    "petty_cash": "lf_petty_cash_access",
    "payroll": "lf_payroll_access",
}

PIN_RE = re.compile(r"^\d{6}$")


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _ensure_aware(dt_val: Optional[datetime]) -> Optional[datetime]:
    if dt_val is None:
        return None
    if dt_val.tzinfo is None:
        return dt_val.replace(tzinfo=timezone.utc)
    return dt_val


def extract_client_ip(request: Request) -> str:
    """Resolve caller IP safely; only trust X-Forwarded-For from explicitly configured proxies."""
    peer_ip = request.client.host if (request.client and request.client.host) else "127.0.0.1"
    trusted = {ip.strip() for ip in (settings.TRUSTED_PROXY_IPS or "").split(",") if ip.strip()}
    if peer_ip in trusted:
        xff = (request.headers.get("x-forwarded-for") or "").strip()
        if xff:
            hops = [h.strip() for h in xff.split(",") if h.strip()]
            for hop in reversed(hops):
                if hop not in trusted:
                    return hop[:64]
    return peer_ip[:64]


def _configured_hash_for_section(section: str) -> Optional[str]:
    raw = (
        settings.MATERIAL_SPEC_PIN_HASH
        if section == "material_spec"
        else settings.PETTY_CASH_PIN_HASH
    )
    if not raw:
        return None
    return raw.strip().strip("'\"")


def get_or_seed_credential(db: Session, section: str) -> Optional[SectionCredential]:
    """Fetch credential record for a section, seeding from hashed env setting if missing."""
    cred = db.query(SectionCredential).filter(SectionCredential.section == section).first()
    if cred:
        return cred
    env_hash = _configured_hash_for_section(section)
    if not env_hash:
        return None
    cred = SectionCredential(section=section, pin_hash=env_hash, token_version=1)
    db.add(cred)
    db.commit()
    db.refresh(cred)
    return cred


def _get_or_init_attempt(db: Session, scope_key: str, client_ip: str, now: datetime) -> SectionPinAttempt:
    attempt = (
        db.query(SectionPinAttempt)
        .filter(
            SectionPinAttempt.section == scope_key,
            SectionPinAttempt.client_ip == client_ip,
        )
        .first()
    )
    if not attempt:
        attempt = SectionPinAttempt(
            section=scope_key,
            client_ip=client_ip,
            failed_attempts=0,
            window_count=0,
            window_started_at=now,
            last_attempt_at=now,
        )
        db.add(attempt)
    return attempt


def _enforce_rate_limit_and_lockout(db: Session, attempt: SectionPinAttempt, now: datetime) -> None:
    locked_until = _ensure_aware(attempt.locked_until)
    if locked_until and locked_until > now:
        remaining = max(1, int((locked_until - now).total_seconds()))
        mins, secs = divmod(remaining, 60)
        wait_label = f"{mins}m {secs}s" if mins else f"{secs}s"
        raise HTTPException(
            status_code=http_status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Too many incorrect attempts. Locked for {wait_label}.",
            headers={"Retry-After": str(remaining)},
        )

    if locked_until and locked_until <= now:
        attempt.locked_until = None
        attempt.failed_attempts = 0

    win_start = _ensure_aware(attempt.window_started_at)
    if not win_start or (now - win_start).total_seconds() >= settings.SECTION_PIN_RATE_LIMIT_WINDOW_SECONDS:
        attempt.window_started_at = now
        attempt.window_count = 0

    attempt.window_count += 1
    attempt.last_attempt_at = now

    if attempt.window_count > settings.SECTION_PIN_RATE_LIMIT_MAX:
        retry_after = max(
            1,
            int(
                settings.SECTION_PIN_RATE_LIMIT_WINDOW_SECONDS
                - (now - _ensure_aware(attempt.window_started_at)).total_seconds()
            ),
        )
        db.commit()
        raise HTTPException(
            status_code=http_status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Rate limit exceeded. Try again in {retry_after}s.",
            headers={"Retry-After": str(retry_after)},
        )


def _record_failure_and_raise(
    db: Session,
    attempt: SectionPinAttempt,
    now: datetime,
    label: str = "Incorrect PIN",
) -> None:
    attempt.failed_attempts += 1
    max_attempts = settings.SECTION_PIN_MAX_ATTEMPTS
    if attempt.failed_attempts >= max_attempts:
        attempt.locked_until = now + timedelta(seconds=settings.SECTION_PIN_LOCKOUT_SECONDS)
        db.commit()
        mins = max(1, settings.SECTION_PIN_LOCKOUT_SECONDS // 60)
        raise HTTPException(
            status_code=http_status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Too many incorrect attempts. Locked for {mins} minute(s).",
            headers={"Retry-After": str(settings.SECTION_PIN_LOCKOUT_SECONDS)},
        )
    remaining_tries = max_attempts - attempt.failed_attempts
    db.commit()
    raise HTTPException(
        status_code=http_status.HTTP_401_UNAUTHORIZED,
        detail=f"{label}. {remaining_tries} attempt(s) remaining.",
    )


def update_section_pin(db: Session, section: str, new_pin: str) -> SectionCredential:
    """Update and bcrypt-hash a section PIN, bump token_version, and clear lockouts."""
    if section not in SECTION_ROUTES:
        raise HTTPException(
            status_code=http_status.HTTP_400_BAD_REQUEST,
            detail="Invalid section.",
        )
    if not PIN_RE.fullmatch(new_pin):
        raise HTTPException(
            status_code=http_status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="PIN must be exactly 6 numeric digits.",
        )
    pin_hash = get_password_hash(new_pin)
    cred = db.query(SectionCredential).filter(SectionCredential.section == section).first()
    if cred:
        cred.pin_hash = pin_hash
        cred.token_version = int(cred.token_version or 1) + 1
    else:
        cred = SectionCredential(section=section, pin_hash=pin_hash, token_version=1)
        db.add(cred)
    db.query(SectionPinAttempt).filter(
        SectionPinAttempt.section.in_([section, f"{section}:change"])
    ).delete(synchronize_session=False)
    db.commit()
    db.refresh(cred)
    return cred


def change_section_pin(
    db: Session,
    section: str,
    current_pin: str,
    new_pin: str,
    confirm_new_pin: str,
    admin: User,
    client_ip: str,
) -> SectionCredential:
    """Verify Current PIN, enforce rules & rate limits, update bcrypt hash, revoke old sessions, and audit."""
    if section not in SECTION_ROUTES:
        raise HTTPException(
            status_code=http_status.HTTP_400_BAD_REQUEST,
            detail="Unknown protected section.",
        )

    now = _utcnow()
    scope_key = f"{section}:change"
    attempt = _get_or_init_attempt(db, scope_key, client_ip, now)
    _enforce_rate_limit_and_lockout(db, attempt, now)

    for val, field_label in [
        (current_pin, "Current PIN"),
        (new_pin, "New 6-digit PIN"),
        (confirm_new_pin, "Confirm New PIN"),
    ]:
        if not PIN_RE.fullmatch(val or ""):
            db.commit()
            raise HTTPException(
                status_code=http_status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"{field_label} must contain exactly 6 numeric digits.",
            )

    if new_pin != confirm_new_pin:
        db.commit()
        raise HTTPException(
            status_code=http_status.HTTP_400_BAD_REQUEST,
            detail="New PIN and Confirm New PIN do not match.",
        )

    cred = get_or_seed_credential(db, section)
    if not cred or not cred.pin_hash:
        db.commit()
        raise HTTPException(
            status_code=http_status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Section PIN credential is not configured on the server.",
        )

    if not verify_password(current_pin, cred.pin_hash):
        _record_failure_and_raise(db, attempt, now, label="Current PIN is incorrect")

    if new_pin == current_pin:
        db.commit()
        raise HTTPException(
            status_code=http_status.HTTP_400_BAD_REQUEST,
            detail="New PIN must be different from Current PIN.",
        )

    # Rotate bcrypt hash, bump token_version (invalidating existing sessions for this module), reset lockouts
    cred.pin_hash = get_password_hash(new_pin)
    cred.token_version = int(cred.token_version or 1) + 1
    attempt.failed_attempts = 0
    attempt.locked_until = None
    db.query(SectionPinAttempt).filter(SectionPinAttempt.section == section).delete(synchronize_session=False)

    audit_entry = SectionPinAuditLog(
        section=section,
        admin_id=admin.id,
        admin_name=admin.name,
        admin_email=admin.email,
        client_ip=client_ip,
        action="pin_changed",
    )
    db.add(audit_entry)
    db.commit()
    db.refresh(cred)
    return cred


def _issue_section_token(section: str, token_version: int, now: datetime) -> str:
    expire = now + timedelta(minutes=settings.SECTION_ACCESS_TOKEN_EXPIRE_MINUTES)
    payload = {
        "sub": f"section:{section}",
        "section": section,
        "ver": int(token_version or 1),
        "type": "section_access",
        "exp": expire,
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def update_module_pin_from_session(
    db: Session,
    section: str,
    new_pin: str,
    confirm_new_pin: str,
    actor: Optional[User],
    client_ip: str,
) -> tuple[SectionCredential, str]:
    """Update a module's 6-digit PIN when authorized by an active unlock cookie or Admin session."""
    if section not in SECTION_ROUTES:
        raise HTTPException(
            status_code=http_status.HTTP_400_BAD_REQUEST,
            detail="Unknown protected section.",
        )

    now = _utcnow()
    scope_key = f"{section}:change"
    attempt = _get_or_init_attempt(db, scope_key, client_ip, now)
    _enforce_rate_limit_and_lockout(db, attempt, now)

    for val, field_label in [
        (new_pin, "New 6-digit PIN"),
        (confirm_new_pin, "Confirm New PIN"),
    ]:
        if not PIN_RE.fullmatch(val or ""):
            db.commit()
            raise HTTPException(
                status_code=http_status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"{field_label} must contain exactly 6 numeric digits.",
            )

    if new_pin != confirm_new_pin:
        db.commit()
        raise HTTPException(
            status_code=http_status.HTTP_400_BAD_REQUEST,
            detail="New PIN and Confirm New PIN do not match.",
        )

    cred = get_or_seed_credential(db, section)
    if not cred or not cred.pin_hash:
        db.commit()
        raise HTTPException(
            status_code=http_status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Section PIN credential is not configured on the server.",
        )

    if verify_password(new_pin, cred.pin_hash):
        db.commit()
        raise HTTPException(
            status_code=http_status.HTTP_400_BAD_REQUEST,
            detail="New PIN must be different from the current PIN.",
        )

    cred.pin_hash = get_password_hash(new_pin)
    cred.token_version = int(cred.token_version or 1) + 1
    attempt.failed_attempts = 0
    attempt.locked_until = None
    db.query(SectionPinAttempt).filter(SectionPinAttempt.section == section).delete(synchronize_session=False)

    audit_entry = SectionPinAuditLog(
        section=section,
        admin_id=actor.id if actor else None,
        admin_name=actor.name if actor else "Unlocked Section Session",
        admin_email=actor.email if actor else "pin-session@local",
        client_ip=client_ip,
        action="pin_changed",
    )
    db.add(audit_entry)
    db.commit()
    db.refresh(cred)
    fresh_token = _issue_section_token(section, cred.token_version, now)
    return cred, fresh_token


def verify_section_pin(
    db: Session,
    section: str,
    pin: str,
    client_ip: str,
) -> str:
    """Verify 6-digit PIN against bcrypt hash with sliding rate limiting & temporary lockout."""
    if section not in SECTION_ROUTES:
        raise HTTPException(
            status_code=http_status.HTTP_400_BAD_REQUEST,
            detail="Unknown protected section.",
        )

    now = _utcnow()
    attempt = _get_or_init_attempt(db, section, client_ip, now)
    module_attempt = _get_or_init_attempt(db, section, "__global__", now)
    global_attempt = _get_or_init_attempt(db, "__all__", "__global__", now)
    _enforce_rate_limit_and_lockout(db, attempt, now)
    _enforce_rate_limit_and_lockout(db, module_attempt, now)
    _enforce_rate_limit_and_lockout(db, global_attempt, now)

    if not PIN_RE.fullmatch(pin or ""):
        db.commit()
        raise HTTPException(
            status_code=http_status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Please enter a 6-digit numeric PIN.",
        )

    cred = get_or_seed_credential(db, section)
    if not cred or not cred.pin_hash:
        db.commit()
        raise HTTPException(
            status_code=http_status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Section PIN credential is not configured on the server.",
        )

    if not verify_password(pin, cred.pin_hash):
        module_attempt.failed_attempts += 1
        global_attempt.failed_attempts += 1
        if module_attempt.failed_attempts >= settings.SECTION_PIN_MAX_ATTEMPTS * 3:
            module_attempt.locked_until = now + timedelta(seconds=settings.SECTION_PIN_LOCKOUT_SECONDS)
        if global_attempt.failed_attempts >= settings.SECTION_PIN_MAX_ATTEMPTS * 5:
            global_attempt.locked_until = now + timedelta(seconds=settings.SECTION_PIN_LOCKOUT_SECONDS)
        _record_failure_and_raise(db, attempt, now, label="Incorrect PIN")

    attempt.failed_attempts = 0
    attempt.locked_until = None
    module_attempt.failed_attempts = 0
    module_attempt.locked_until = None
    global_attempt.failed_attempts = 0
    global_attempt.locked_until = None
    db.commit()

    return _issue_section_token(section, cred.token_version, now)


def verify_payroll_credentials(
    db: Session,
    user_id: str,
    password: str,
    client_ip: str,
) -> Tuple[str, str]:
    """Verify Payroll credentials against bcrypt hashes in backend config with rate limiting."""
    now = _utcnow()
    attempt = _get_or_init_attempt(db, "payroll", client_ip, now)
    _enforce_rate_limit_and_lockout(db, attempt, now)

    raw_accounts = (settings.PAYROLL_ACCOUNTS_JSON or "").strip()
    if not raw_accounts:
        db.commit()
        raise HTTPException(
            status_code=http_status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Payroll authentication is not configured on the server.",
        )
    try:
        accounts = json.loads(raw_accounts)
    except ValueError:
        db.commit()
        raise HTTPException(
            status_code=http_status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Payroll authentication configuration is invalid.",
        )

    clean_id = (user_id or "").strip()
    matched_account = next((a for a in accounts if a.get("userId") == clean_id), None)
    if not matched_account or not verify_password(password or "", matched_account.get("password_hash", "")):
        _record_failure_and_raise(db, attempt, now, label="Invalid Payroll User ID or Password")

    attempt.failed_attempts = 0
    attempt.locked_until = None
    db.commit()
    token = _issue_section_token("payroll", 1, now)
    return token, matched_account.get("label", "Payroll")


def change_payroll_password(
    db: Session,
    current_password: str,
    new_username: str,
    new_password: str,
    client_ip: str,
) -> None:
    """Verify current Payroll password and update username + bcrypt password hash in config and .env."""
    from pathlib import Path
    clean_user = (new_username or "").strip()
    if len(clean_user) < 3:
        raise HTTPException(
            status_code=http_status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="New username must be at least 3 characters.",
        )
    if len(new_password) < 6:
        raise HTTPException(
            status_code=http_status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="New password must be at least 6 characters.",
        )
    now = _utcnow()
    attempt = _get_or_init_attempt(db, "payroll:change", client_ip, now)
    _enforce_rate_limit_and_lockout(db, attempt, now)

    raw_accounts = (settings.PAYROLL_ACCOUNTS_JSON or "").strip()
    accounts = json.loads(raw_accounts) if raw_accounts else []
    matched = next(
        (a for a in accounts if verify_password(current_password or "", a.get("password_hash", ""))),
        None,
    )
    if not matched:
        _record_failure_and_raise(db, attempt, now, label="Current password is incorrect")

    matched["userId"] = clean_user
    matched["password_hash"] = get_password_hash(new_password)
    updated_json = json.dumps(accounts)
    settings.PAYROLL_ACCOUNTS_JSON = updated_json
    env_path = Path(__file__).resolve().parents[2] / ".env"
    if env_path.exists():
        lines = env_path.read_text(encoding="utf-8").splitlines()
        new_lines = [
            f"PAYROLL_ACCOUNTS_JSON={updated_json}" if l.startswith("PAYROLL_ACCOUNTS_JSON=") else l
            for l in lines
        ]
        env_path.write_text("\n".join(new_lines) + "\n", encoding="utf-8")

    attempt.failed_attempts = 0
    attempt.locked_until = None
    db.commit()


def verify_section_token(db: Session, token: Optional[str], section: str) -> bool:
    """Validate signed HttpOnly section access JWT, section claim, and active token_version."""
    if not token or section not in SECTION_ROUTES:
        return False
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
    except PyJWTError:
        return False
    if payload.get("type") != "section_access" or payload.get("section") != section:
        return False
    if section == "payroll":
        return payload.get("ver") == 1
    cred = get_or_seed_credential(db, section)
    if not cred:
        return False
    return payload.get("ver") == int(cred.token_version or 1)


def get_security_overview(db: Session) -> SecuritySettingsOverviewResponse:
    """Return non-sensitive metadata and audit logs for both protected modules (never PINs or hashes)."""
    modules: List[SectionModuleSummaryOut] = []
    for sec in ("material_spec", "petty_cash"):
        cred = get_or_seed_credential(db, sec)
        latest_audit = (
            db.query(SectionPinAuditLog)
            .filter(SectionPinAuditLog.section == sec)
            .order_by(SectionPinAuditLog.changed_at.desc())
            .first()
        )
        meta = SECTION_METADATA[sec]
        last_updated = None
        if latest_audit:
            last_updated = _ensure_aware(latest_audit.changed_at)
        elif cred and cred.updated_at:
            last_updated = _ensure_aware(cred.updated_at)

        modules.append(
            SectionModuleSummaryOut(
                section=sec,  # type: ignore[arg-type]
                module_label=meta["module_label"],
                route_path=meta["route_path"],
                description=meta["description"],
                is_configured=bool(cred and cred.pin_hash),
                last_updated_at=last_updated,
                last_changed_by=latest_audit.admin_name if latest_audit else None,
            )
        )

    logs = (
        db.query(SectionPinAuditLog)
        .order_by(SectionPinAuditLog.changed_at.desc())
        .limit(30)
        .all()
    )
    audit_out = [
        SectionPinAuditLogOut(
            id=row.id,
            section=row.section,  # type: ignore[arg-type]
            module_label=SECTION_METADATA.get(row.section, {}).get("module_label", row.section),
            admin_name=row.admin_name,
            admin_email=row.admin_email,
            client_ip=row.client_ip,
            action=row.action,
            changed_at=_ensure_aware(row.changed_at) or _utcnow(),
        )
        for row in logs
    ]
    return SecuritySettingsOverviewResponse(modules=modules, audit_logs=audit_out)
