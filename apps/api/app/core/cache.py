from __future__ import annotations

import json
from typing import Any
from urllib.parse import quote

from fastapi import Request
import httpx

from app.core.config import get_settings
from app.core.exceptions import AppError

_TIMEOUT = 1.5


def _headers() -> dict[str, str]:
    settings = get_settings()
    return {"Authorization": f"Bearer {settings.upstash_redis_rest_token}"}


def cache_get_json(key: str) -> Any | None:
    settings = get_settings()
    if not settings.redis_enabled:
        return None
    base = settings.upstash_redis_rest_url.rstrip("/")
    try:
        resp = httpx.get(f"{base}/get/{quote(key, safe='')}", headers=_headers(), timeout=_TIMEOUT)
        if resp.status_code != 200:
            return None
        raw = resp.json().get("result")
        if raw is None:
            return None
        return json.loads(raw)
    except Exception:
        return None


def cache_set_json(key: str, value: Any, ttl_seconds: int = 30) -> None:
    settings = get_settings()
    if not settings.redis_enabled:
        return
    base = settings.upstash_redis_rest_url.rstrip("/")
    try:
        payload = json.dumps(value, separators=(",", ":"))
        httpx.post(
            f"{base}/set/{quote(key, safe='')}?EX={max(1, int(ttl_seconds))}",
            headers=_headers(),
            content=payload.encode("utf-8"),
            timeout=_TIMEOUT,
        )
    except Exception:
        return


def cache_delete(*keys: str) -> None:
    settings = get_settings()
    if not settings.redis_enabled or not keys:
        return
    base = settings.upstash_redis_rest_url.rstrip("/")
    try:
        joined = "/".join(quote(k, safe="") for k in keys)
        httpx.post(f"{base}/del/{joined}", headers=_headers(), timeout=_TIMEOUT)
    except Exception:
        return


def rate_limit_allow(key: str, limit: int, window_seconds: int) -> bool:
    settings = get_settings()
    if not settings.redis_enabled:
        return True
    base = settings.upstash_redis_rest_url.rstrip("/")
    try:
        resp = httpx.post(
            f"{base}/pipeline",
            headers=_headers(),
            json=[
                ["INCR", key],
                ["EXPIRE", key, str(max(1, int(window_seconds))), "NX"],
            ],
            timeout=_TIMEOUT,
        )
        if resp.status_code != 200:
            return True
        results = resp.json()
        if isinstance(results, list) and results:
            count = int(results[0].get("result", 1))
            return count <= limit
        return True
    except Exception:
        return True


def rate_limit(scope: str, limit: int, window_seconds: int):
    def _dep(request: Request) -> None:
        fwd = request.headers.get("x-forwarded-for", "")
        ip = fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else "unknown")
        if not rate_limit_allow(f"rl:{scope}:{ip}", limit, window_seconds):
            raise AppError(429, "RATE_LIMITED", "Too many requests. Please wait a moment and try again.")

    return _dep
