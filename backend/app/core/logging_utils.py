"""Structured PII-safe logging helpers."""

import json
import logging
from typing import Any, Optional


_logger = logging.getLogger("leadflow.structured")


def log_structured_event(
    level: int,
    event: str,
    *,
    method: Optional[str] = None,
    path: Optional[str] = None,
    status_code: Optional[int] = None,
    user_id: Optional[str] = None,
    entity_id: Optional[str] = None,
    branch: Optional[str] = None,
    error_type: Optional[str] = None,
    extra: Optional[dict[str, Any]] = None,
) -> None:
    """Emit a structured JSON log record without PII (never logs names, phones, or emails)."""
    payload: dict[str, Any] = {"event": event}
    if method:
        payload["method"] = method
    if path:
        payload["path"] = path
    if status_code is not None:
        payload["status_code"] = status_code
    if user_id:
        payload["user_id"] = str(user_id)
    if entity_id:
        payload["entity_id"] = str(entity_id)
    if branch:
        payload["branch"] = branch
    if error_type:
        payload["error_type"] = error_type
    if extra:
        payload.update(extra)
    _logger.log(level, json.dumps(payload, default=str))
