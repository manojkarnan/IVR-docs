"""Rate limiting helpers for authentication and client creation endpoints."""

from collections import defaultdict, deque
from datetime import datetime, timezone
import math
import os
import threading
import time
from fastapi import HTTPException, Request, status


_RATE_LOCK = threading.Lock()
_BUCKETS: dict[str, deque[float]] = defaultdict(deque)


def reset_rate_limits() -> None:
    """Clear in-memory rate-limit buckets (used by automated test suites)."""
    with _RATE_LOCK:
        _BUCKETS.clear()


def extract_client_ip(request: Request) -> str:
    """Resolve caller IP safely across direct connections and Vercel/proxy headers."""
    vercel_fwd = request.headers.get("x-vercel-forwarded-for", "").strip()
    if vercel_fwd:
        return vercel_fwd.split(",")[0].strip()

    fwd = request.headers.get("x-forwarded-for", "").strip()
    is_vercel = bool(os.environ.get("VERCEL"))
    if fwd and (is_vercel or not request.client or request.client.host in {"127.0.0.1", "::1"}):
        return fwd.split(",")[0].strip()

    real_ip = request.headers.get("x-real-ip", "").strip()
    if real_ip and is_vercel:
        return real_ip

    if request.client and request.client.host:
        return request.client.host
    return "127.0.0.1"


def enforce_rate_limit(
    bucket_key: str,
    limit: int,
    window_seconds: int = 60,
    detail: str = "Too many requests. Please slow down.",
) -> None:
    """Sliding-window limiter raising HTTP 429 with Retry-After when exceeded."""
    now = time.monotonic()
    cutoff = now - window_seconds
    with _RATE_LOCK:
        q = _BUCKETS[bucket_key]
        while q and q[0] <= cutoff:
            q.popleft()
        if len(q) >= limit:
            retry_after = max(1, math.ceil(window_seconds - (now - q[0])))
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=detail,
                headers={"Retry-After": str(retry_after)},
            )
        q.append(now)


def enforce_ip_rate_limit(
    request: Request,
    scope: str,
    limit: int = 5,
    window_seconds: int = 60,
) -> None:
    """Enforce per-IP rate limiting for sensitive endpoints such as login."""
    ip = extract_client_ip(request)
    enforce_rate_limit(
        bucket_key=f"ip:{scope}:{ip}",
        limit=limit,
        window_seconds=window_seconds,
        detail="Too many login attempts from this IP. Please try again later.",
    )


def enforce_user_rate_limit(
    user_id: str,
    scope: str,
    limit: int = 20,
    window_seconds: int = 60,
) -> None:
    """Enforce per-user rate limiting for resource creation endpoints."""
    enforce_rate_limit(
        bucket_key=f"user:{scope}:{user_id}",
        limit=limit,
        window_seconds=window_seconds,
        detail="Rate limit exceeded. Too many requests in a short period.",
    )
