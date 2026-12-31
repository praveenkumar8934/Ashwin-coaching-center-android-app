from __future__ import annotations

import hashlib
import hmac
from datetime import UTC, datetime
from urllib.parse import urlparse

import httpx

from app.core.config import get_settings
from app.core.resilience import circuit_breaker


def _sign(key: bytes, msg: str) -> bytes:
    return hmac.new(key, msg.encode("utf-8"), hashlib.sha256).digest()


def _get_signature_key(secret_key: str, date_stamp: str, region: str = "auto", service: str = "s3") -> bytes:
    k_date = _sign(("AWS4" + secret_key).encode("utf-8"), date_stamp)
    k_region = _sign(k_date, region)
    k_service = _sign(k_region, service)
    return _sign(k_service, "aws4_request")


def upload_bytes_to_r2(*, object_key: str, data: bytes, content_type: str) -> str:
    """Upload bytes to Cloudflare R2 using AWS SigV4 over HTTP PUT and return the public URL."""
    settings = get_settings()
    if not settings.r2_enabled:
        raise RuntimeError("Cloudflare R2 storage is not configured.")

    endpoint = settings.r2_endpoint.rstrip("/")
    parsed = urlparse(endpoint)
    host = parsed.netloc
    bucket = settings.r2_bucket_name.strip("/")
    clean_key = object_key.lstrip("/")
    canonical_uri = f"/{bucket}/{clean_key}"
    url = f"{endpoint}{canonical_uri}"

    now = datetime.now(UTC)
    amz_date = now.strftime("%Y%m%dT%H%M%SZ")
    date_stamp = now.strftime("%Y%m%d")
    payload_hash = hashlib.sha256(data).hexdigest()

    canonical_headers = (
        f"content-type:{content_type}\n"
        f"host:{host}\n"
        f"x-amz-content-sha256:{payload_hash}\n"
        f"x-amz-date:{amz_date}\n"
    )
    signed_headers = "content-type;host;x-amz-content-sha256;x-amz-date"
    canonical_request = (
        f"PUT\n{canonical_uri}\n\n{canonical_headers}\n{signed_headers}\n{payload_hash}"
    )

    credential_scope = f"{date_stamp}/auto/s3/aws4_request"
    string_to_sign = (
        f"AWS4-HMAC-SHA256\n{amz_date}\n{credential_scope}\n"
        f"{hashlib.sha256(canonical_request.encode('utf-8')).hexdigest()}"
    )
    signing_key = _get_signature_key(settings.r2_secret_access_key, date_stamp)
    signature = hmac.new(signing_key, string_to_sign.encode("utf-8"), hashlib.sha256).hexdigest()

    auth_header = (
        f"AWS4-HMAC-SHA256 Credential={settings.r2_access_key_id}/{credential_scope}, "
        f"SignedHeaders={signed_headers}, Signature={signature}"
    )

    if not circuit_breaker.allow_request("r2"):
        raise RuntimeError("R2 upload temporarily paused by circuit breaker")

    resp = httpx.put(
        url,
        content=data,
        headers={
            "Content-Type": content_type,
            "x-amz-content-sha256": payload_hash,
            "x-amz-date": amz_date,
            "Authorization": auth_header,
        },
        timeout=20.0,
    )
    if resp.status_code not in (200, 201):
        circuit_breaker.record_failure("r2")
        raise RuntimeError(f"R2 upload failed with status {resp.status_code}")

    circuit_breaker.record_success("r2")

    public_base = settings.r2_public_url.rstrip("/")
    return f"{public_base}/{clean_key}" if public_base else url
