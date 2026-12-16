"""Server-side Supabase PostgREST RPC bridge for Payroll and Material Spec storage."""

from typing import Any, Dict, List
import httpx
from fastapi import HTTPException, status as http_status

from app.core.config import settings


def _call_rpc(fn_name: str, payload: Dict[str, Any]) -> Any:
    base_url = (settings.SUPABASE_URL or "").rstrip("/")
    api_key = (settings.SUPABASE_PUBLISHABLE_KEY or "").strip()
    rpc_secret = (settings.SUPABASE_RPC_SECRET or "").strip()
    if not base_url or not api_key or not rpc_secret:
        raise HTTPException(
            status_code=http_status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase module storage is not configured on the server.",
        )
    url = f"{base_url}/rest/v1/rpc/{fn_name}"
    headers = {
        "apikey": api_key,
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    body = {"p_secret": rpc_secret, **payload}
    try:
        with httpx.Client(timeout=15.0) as client:
            resp = client.post(url, headers=headers, json=body)
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=http_status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to reach Supabase: {exc}",
        )
    if resp.status_code >= 400:
        raise HTTPException(
            status_code=http_status.HTTP_502_BAD_GATEWAY,
            detail=f"Supabase RPC {fn_name} failed ({resp.status_code}).",
        )
    if not resp.content:
        return None
    return resp.json()


def get_payroll_storage() -> Dict[str, str]:
    rows = _call_rpc("get_payroll_storage", {}) or []
    return {r["storage_key"]: r["storage_value"] for r in rows if "storage_key" in r}


def upsert_payroll_storage(items: Dict[str, str]) -> None:
    for k, v in items.items():
        if isinstance(k, str) and isinstance(v, str) and k:
            _call_rpc("upsert_payroll_storage", {"p_key": k[:200], "p_value": v})


def clear_payroll_storage() -> None:
    _call_rpc("clear_payroll_storage", {})


def list_material_spec_records() -> List[Dict[str, Any]]:
    return _call_rpc("list_material_spec_records", {}) or []


def upsert_material_spec_record(record: Dict[str, Any]) -> None:
    _call_rpc(
        "upsert_material_spec_record",
        {
            "p_id": str(record.get("id", ""))[:120],
            "p_file_name": str(record.get("file_name", "Spec_Record.pdf"))[:255],
            "p_consumer_name": (record.get("consumer_name") or "")[:200] or None,
            "p_application_number": (record.get("application_number") or "")[:200] or None,
            "p_preview_data_url": record.get("preview_data_url") or None,
            "p_pdf_base64": record.get("pdf_base64") or None,
        },
    )


def clear_material_spec_records() -> None:
    _call_rpc("clear_material_spec_records", {})
