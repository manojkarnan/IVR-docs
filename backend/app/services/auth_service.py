from datetime import timedelta
from sqlalchemy.orm import Session
from fastapi import HTTPException, status
from app.models.user import User
from app.schemas.auth import UserCreate, LoginRequest
from app.core.security import (
    get_password_hash,
    verify_password,
    hash_token,
    create_access_token,
    create_refresh_token,
    decode_token,
)


from sqlalchemy import func
from sqlalchemy.exc import IntegrityError


from datetime import datetime, timedelta, timezone
from collections import defaultdict
import threading

# Brute force login protection
_lock = threading.Lock()
_failed_attempts = defaultdict(list)
MAX_FAILED_ATTEMPTS = 5
LOCKOUT_MINUTES = 5


def _check_rate_limit(identifier: str):
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(minutes=LOCKOUT_MINUTES)
    with _lock:
        # Keep only recent failures
        _failed_attempts[identifier] = [t for t in _failed_attempts[identifier] if t > cutoff]
        if len(_failed_attempts[identifier]) >= MAX_FAILED_ATTEMPTS:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Too many failed login attempts. Account temporarily locked for security. Please try again after {LOCKOUT_MINUTES} minutes.",
                headers={"Retry-After": str(LOCKOUT_MINUTES * 60)},
            )


def _record_failure(identifier: str):
    with _lock:
        _failed_attempts[identifier].append(datetime.now(timezone.utc))


def _record_success(identifier: str):
    with _lock:
        if identifier in _failed_attempts:
            del _failed_attempts[identifier]


class AuthService:
    def register(self, db: Session, data: UserCreate) -> User:
        clean_email = data.email.strip().lower()
        existing = db.query(User).filter(func.lower(User.email) == clean_email).first()
        if existing:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Email already registered",
            )
        try:
            user = User(
                name=data.name.strip(),
                email=clean_email,
                branch=data.branch or "chennai",
                password_hash=get_password_hash(data.password),
            )
            db.add(user)
            db.commit()
            db.refresh(user)
            return user
        except IntegrityError:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Email already registered",
            )

    def login(self, db: Session, data: LoginRequest) -> dict:
        clean_email = data.email.strip().lower()
        _check_rate_limit(clean_email)

        user = db.query(User).filter(func.lower(User.email) == clean_email).first()
        if not user or not verify_password(data.password, user.password_hash):
            _record_failure(clean_email)
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Incorrect email/username or password",
            )
        if not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Your account has been deactivated by the Administrator. Please contact your administrator for access.",
            )
        _record_success(clean_email)
        access_token = create_access_token(str(user.id))
        refresh_token = create_refresh_token(str(user.id))
        # Store hashed refresh token and update activity
        user.refresh_token_hash = hash_token(refresh_token)
        user.last_active_at = func.now()
        db.commit()
        return {
            "access_token": access_token,
            "refresh_token": refresh_token,
            "token_type": "bearer",
            "user": user,
        }

    def admin_login(self, db: Session, data: LoginRequest) -> dict:
        clean_email = data.email.strip().lower()
        _check_rate_limit(clean_email)

        user = db.query(User).filter(func.lower(User.email) == clean_email).first()
        if not user or not verify_password(data.password, user.password_hash):
            _record_failure(clean_email)
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Incorrect email/username or password",
            )
        if not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Your admin account is deactivated. Please contact your system owner.",
            )
        from app.models.user import UserRole
        if user.role != UserRole.admin and getattr(user.role, "value", str(user.role)) != "admin":
            _record_failure(clean_email)
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied: This login portal is strictly reserved for authorized System Administrators.",
            )
        _record_success(clean_email)
        access_token = create_access_token(str(user.id))
        refresh_token = create_refresh_token(str(user.id))
        user.refresh_token_hash = hash_token(refresh_token)
        user.last_active_at = func.now()
        db.commit()
        return {
            "access_token": access_token,
            "refresh_token": refresh_token,
            "token_type": "bearer",
            "user": user,
        }

    def refresh(self, db: Session, refresh_token: str) -> dict:
        payload = decode_token(refresh_token)
        if not payload or payload.get("type") != "refresh":
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid refresh token",
            )
        import uuid
        try:
            user_uuid = uuid.UUID(payload.get("sub"))
        except (ValueError, AttributeError):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid refresh token",
            )
        user = db.query(User).filter(User.id == user_uuid, User.is_active == True).first()
        if not user or not user.refresh_token_hash:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid refresh token",
            )
        # Allow valid signed refresh tokens as long as session wasn't explicitly revoked (logout/password reset),
        # so multi-tab logins don't invalidate each other.
        new_access_token = create_access_token(str(user.id))
        new_refresh_token = create_refresh_token(str(user.id))
        user.refresh_token_hash = hash_token(new_refresh_token)
        db.commit()
        return {
            "access_token": new_access_token,
            "refresh_token": new_refresh_token,
            "token_type": "bearer",
            "user": user,
        }

    def logout(self, db: Session, user: User) -> None:
        user.refresh_token_hash = None
        db.commit()


auth_service = AuthService()
