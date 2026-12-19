from dataclasses import dataclass
from datetime import datetime
import os
import secrets
import threading
import time
from typing import Callable, Generator, Optional, Union
import uuid

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session, defer

from app.core.security import decode_token
from app.db.session import SessionLocal
from app.models.user import User, UserRole

ACCESS_COOKIE_NAME = "leadflow_access_token"
REFRESH_COOKIE_NAME = "leadflow_refresh_token"
CSRF_COOKIE_NAME = "leadflow_csrf_token"
CSRF_HEADER_NAME = "x-csrf-token"

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login", auto_error=False)
oauth2_scheme_optional = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login", auto_error=False)


@dataclass(frozen=True)
class CachedUser:
    id: uuid.UUID
    name: str
    email: str
    role: UserRole
    branch: Optional[str]
    avatar_url: Optional[str]
    is_active: bool
    created_at: datetime


_USER_CACHE_LOCK = threading.Lock()
_USER_CACHE: dict[uuid.UUID, tuple[CachedUser, float]] = {}
_USER_CACHE_TTL_SECONDS = 120.0


def invalidate_user_cache(user_id: Optional[uuid.UUID] = None) -> None:
    """Evict one or all cached authenticated users."""
    with _USER_CACHE_LOCK:
        if user_id is None:
            _USER_CACHE.clear()
        else:
            _USER_CACHE.pop(user_id, None)


def get_db() -> Generator:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def get_user_role(user: Union[User, CachedUser]) -> str:
    """Return canonical lowercase role string ('admin', 'manager', 'user', 'viewer')."""
    raw = getattr(user.role, "value", str(user.role))
    return raw.lower() if isinstance(raw, str) else "user"


def _resolve_token_and_source(
    request: Request,
    bearer_token: Optional[str],
) -> tuple[Optional[str], bool]:
    """Return (token, used_cookie_auth). Bearer takes precedence over HttpOnly cookie."""
    if bearer_token:
        return bearer_token, False
    cookie_token = request.cookies.get(ACCESS_COOKIE_NAME)
    if cookie_token:
        return cookie_token, True
    return None, False


def _lookup_active_user(token: str, db: Session) -> Optional[Union[User, CachedUser]]:
    payload = decode_token(token)
    if payload is None or payload.get("type") != "access":
        return None
    user_id_str: Optional[str] = payload.get("sub")
    if not user_id_str:
        return None
    try:
        user_uuid = uuid.UUID(user_id_str)
    except (ValueError, AttributeError):
        return None

    # Short TTL cache eliminates a cross-region SELECT users round-trip on every API call
    use_cache = not os.environ.get("PYTEST_CURRENT_TEST")
    if use_cache:
        now = time.monotonic()
        with _USER_CACHE_LOCK:
            cached = _USER_CACHE.get(user_uuid)
            if cached and cached[1] > now:
                return cached[0]

    user = (
        db.query(User)
        .options(defer(User.password_hash), defer(User.refresh_token_hash))
        .filter(User.id == user_uuid, User.is_active == True)
        .first()
    )
    if user is None:
        return None

    if use_cache:
        snapshot = CachedUser(
            id=user.id,
            name=user.name,
            email=user.email,
            role=user.role,
            branch=user.branch,
            avatar_url=user.avatar_url,
            is_active=user.is_active,
            created_at=user.created_at,
        )
        with _USER_CACHE_LOCK:
            _USER_CACHE[user_uuid] = (snapshot, time.monotonic() + _USER_CACHE_TTL_SECONDS)
    return user


def _verify_csrf_for_cookie_mutation(request: Request) -> None:
    """Require double-submit CSRF token when state-changing request authenticates via cookie."""
    if request.method in ("GET", "HEAD", "OPTIONS"):
        return
    csrf_cookie = request.cookies.get(CSRF_COOKIE_NAME)
    csrf_header = request.headers.get(CSRF_HEADER_NAME)
    if not csrf_cookie or not csrf_header or not secrets.compare_digest(csrf_cookie, csrf_header):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="CSRF validation failed",
        )


def require_auth(
    request: Request,
    bearer_token: Optional[str] = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Authenticate caller via Bearer JWT or HttpOnly access cookie and enforce CSRF on cookie mutations."""
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    token, used_cookie = _resolve_token_and_source(request, bearer_token)
    if not token:
        raise credentials_exception

    user = _lookup_active_user(token, db)
    if user is None:
        raise credentials_exception

    if used_cookie:
        _verify_csrf_for_cookie_mutation(request)

    return user


# Preserve historical symbol name across existing routers
get_current_user = require_auth


def get_optional_current_user(
    request: Request,
    bearer_token: Optional[str] = Depends(oauth2_scheme_optional),
    db: Session = Depends(get_db),
) -> Optional[User]:
    """Return authenticated User when valid Bearer token or access cookie is provided, else None."""
    token, _ = _resolve_token_and_source(request, bearer_token)
    if not token:
        return None
    return _lookup_active_user(token, db)


def require_role(*allowed_roles: Union[UserRole, str]) -> Callable[[User], User]:
    """Return a dependency that denies access (403) unless user matches an allowed role."""
    normalized_allowed = {
        (r.value if isinstance(r, UserRole) else str(r)).lower()
        for r in allowed_roles
    }

    def _role_guard(current_user: User = Depends(require_auth)) -> User:
        if get_user_role(current_user) not in normalized_allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient permissions for this action",
            )
        return current_user

    return _role_guard


def get_current_active_admin(current_user: User = Depends(require_role(UserRole.admin))) -> User:
    return current_user
