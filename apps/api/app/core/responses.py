from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from fastapi import Request


def _meta(request: Request | None = None) -> dict[str, Any]:
    return {
        "request_id": getattr(request.state, "request_id", "unknown") if request else "unknown",
        "timestamp": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
    }


def ok(data: Any, request: Request | None = None, pagination: dict[str, Any] | None = None) -> dict[str, Any]:
    res: dict[str, Any] = {"success": True, "data": data}
    if pagination is not None:
        res["pagination"] = pagination
    res["meta"] = _meta(request)
    return res


def err(code: str, message: str, request: Request | None = None, details: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    error_obj: dict[str, Any] = {"code": code, "message": message}
    if details:
        error_obj["details"] = details
    return {"success": False, "error": error_obj, "meta": _meta(request)}
