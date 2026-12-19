import logging
import secrets
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.dependencies import (
    ACCESS_COOKIE_NAME,
    CSRF_COOKIE_NAME,
    CSRF_HEADER_NAME,
    REFRESH_COOKIE_NAME,
    get_current_user,
    get_db,
    invalidate_user_cache,
)
from app.core.logging_utils import log_structured_event
from app.core.rate_limit import enforce_ip_rate_limit
from app.models.user import User
from app.schemas.auth import (
    LoginRequest,
    RefreshRequest,
    TokenResponse,
    UserOut,
    UserUpdate,
)
from app.services.auth_service import auth_service

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _is_https_request(request: Request) -> bool:
    forwarded_proto = (request.headers.get("x-forwarded-proto") or "").split(",")[0].strip().lower()
    return request.url.scheme == "https" or forwarded_proto == "https"


def _set_auth_cookies(
    request: Request,
    response: Response,
    access_token: str,
    refresh_token: str,
) -> None:
    is_secure = _is_https_request(request)
    response.set_cookie(
        key=ACCESS_COOKIE_NAME,
        value=access_token,
        max_age=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        httponly=True,
        samesite="lax",
        secure=is_secure,
        path="/",
    )
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=refresh_token,
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400,
        httponly=True,
        samesite="lax",
        secure=is_secure,
        path="/",
    )
    response.set_cookie(
        key=CSRF_COOKIE_NAME,
        value=secrets.token_urlsafe(32),
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400,
        httponly=False,
        samesite="lax",
        secure=is_secure,
        path="/",
    )


def _clear_auth_cookies(request: Request, response: Response) -> None:
    is_secure = _is_https_request(request)
    for key in (ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME, CSRF_COOKIE_NAME):
        response.delete_cookie(
            key=key,
            path="/",
            samesite="lax",
            secure=is_secure,
        )


@router.post("/register", status_code=status.HTTP_403_FORBIDDEN)
def register():
    """Public self-registration is disabled. Employee accounts are created by Admin."""
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Public self-registration is disabled. Employee accounts are provisioned exclusively by the Administrator.",
    )


@router.post(
    "/login",
    response_model=TokenResponse,
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {
                "application/json": {
                    "schema": LoginRequest.model_json_schema(),
                },
                "application/x-www-form-urlencoded": {
                    "schema": {
                        "type": "object",
                        "properties": {
                            "username": {"type": "string"},
                            "password": {"type": "string", "format": "password"},
                        },
                        "required": ["username", "password"],
                    }
                },
            },
        }
    },
)
async def login(request: Request, response: Response, db: Session = Depends(get_db)):
    """Login via JSON (frontend) or OAuth2 form-urlencoded (Swagger UI), issuing HttpOnly cookies and tokens."""
    enforce_ip_rate_limit(request, scope="auth_login", limit=5, window_seconds=60)

    content_type = (request.headers.get("content-type") or "").lower()
    if "application/x-www-form-urlencoded" in content_type or "multipart/form-data" in content_type:
        form = await request.form()
        raw_payload = {
            "email": form.get("username") or form.get("email"),
            "password": form.get("password"),
        }
    else:
        try:
            raw_payload = await request.json()
        except Exception:
            raise HTTPException(
                status_code=422,
                detail="Input should be a valid JSON object or form-urlencoded body",
            )
    try:
        data = LoginRequest.model_validate(raw_payload)
    except ValidationError as exc:
        raise HTTPException(
            status_code=422,
            detail=exc.errors(),
        )

    result = auth_service.login(db, data)
    _set_auth_cookies(request, response, result["access_token"], result["refresh_token"])
    log_structured_event(
        logging.INFO,
        "auth_login_success",
        method="POST",
        path="/api/v1/auth/login",
        status_code=200,
        user_id=str(result["user"].id),
        branch=result["user"].branch,
    )
    return result


@router.post("/admin-login", response_model=TokenResponse)
def admin_login(
    data: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    """Dedicated secure login for System Administrators."""
    enforce_ip_rate_limit(request, scope="auth_login", limit=5, window_seconds=60)
    result = auth_service.admin_login(db, data)
    _set_auth_cookies(request, response, result["access_token"], result["refresh_token"])
    log_structured_event(
        logging.INFO,
        "auth_admin_login_success",
        method="POST",
        path="/api/v1/auth/admin-login",
        status_code=200,
        user_id=str(result["user"].id),
        branch=result["user"].branch,
    )
    return result


@router.post("/refresh", response_model=TokenResponse)
def refresh(
    request: Request,
    response: Response,
    data: Optional[RefreshRequest] = None,
    db: Session = Depends(get_db),
):
    """Rotate refresh token from JSON body or HttpOnly cookie and reissue cookies."""
    body_token = data.refresh_token if data and data.refresh_token else None
    cookie_token = request.cookies.get(REFRESH_COOKIE_NAME)

    if not body_token and cookie_token:
        csrf_cookie = request.cookies.get(CSRF_COOKIE_NAME)
        csrf_header = request.headers.get(CSRF_HEADER_NAME)
        if not csrf_cookie or not csrf_header or not secrets.compare_digest(csrf_cookie, csrf_header):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="CSRF validation failed",
            )

    refresh_token = body_token or cookie_token
    if not refresh_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing refresh token",
        )

    result = auth_service.refresh(db, refresh_token)
    _set_auth_cookies(request, response, result["access_token"], result["refresh_token"])
    return result


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(
    request: Request,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Invalidate the current user's refresh token and clear HttpOnly auth cookies."""
    db_user = db.query(User).filter(User.id == current_user.id).first()
    if db_user:
        auth_service.logout(db, db_user)
    invalidate_user_cache(current_user.id)
    _clear_auth_cookies(request, response)


@router.get("/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)):
    """Get current authenticated user's profile."""
    return current_user


@router.put("/me", response_model=UserOut)
def update_me(
    data: UserUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Update current user's profile."""
    db_user = db.query(User).filter(User.id == current_user.id).first()
    if not db_user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    if data.name:
        db_user.name = data.name
    if data.avatar_url is not None:
        db_user.avatar_url = data.avatar_url
    db.commit()
    db.refresh(db_user)
    invalidate_user_cache(current_user.id)
    return db_user
