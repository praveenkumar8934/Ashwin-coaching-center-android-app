from __future__ import annotations

import hashlib
import hmac
import re
import secrets
from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError

from app.core.config import get_settings

_hasher = PasswordHasher(time_cost=2, memory_cost=65536, parallelism=2)


def normalize_indian_phone(raw: str) -> str | None:
    digits = re.sub(r"\D", "", raw)
    if len(digits) == 10 and digits[0] in "6789":
        return f"+91{digits}"
    if len(digits) == 12 and digits.startswith("91") and digits[2] in "6789":
        return f"+{digits}"
    return None


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return _hasher.verify(password_hash, password)
    except (VerifyMismatchError, InvalidHashError):
        return False


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def hash_otp(phone: str, code: str) -> str:
    settings = get_settings()
    msg = f"{phone}:{code}".encode("utf-8")
    key = settings.jwt_secret_key.encode("utf-8")
    return hmac.new(key, msg, hashlib.sha256).hexdigest()


def verify_otp_hash(phone: str, code: str, expected_hash: str) -> bool:
    return hmac.compare_digest(hash_otp(phone, code), expected_hash)


def _student_qr_signature(student_id: str, admission_number: str) -> str:
    settings = get_settings()
    msg = f"qr:{student_id.strip()}:{admission_number.strip().upper()}".encode("utf-8")
    key = settings.jwt_secret_key.encode("utf-8")
    return hmac.new(key, msg, hashlib.sha256).hexdigest()[:16]


def sign_student_qr(student_id: str, admission_number: str) -> str:
    return f"ACC-SIG:{student_id.strip()}:{_student_qr_signature(student_id, admission_number)}"


def verify_student_qr_signature(student_id: str, admission_number: str, signature: str) -> bool:
    expected = _student_qr_signature(student_id, admission_number)
    return hmac.compare_digest(expected, signature.strip().lower())


def generate_otp_code() -> str:
    return f"{secrets.randbelow(900000) + 100000}"


def generate_opaque_token(n_bytes: int = 48) -> str:
    return secrets.token_urlsafe(n_bytes)


def create_access_token(*, user_id: str, session_id: str, role_code: str) -> tuple[str, datetime]:
    settings = get_settings()
    now = datetime.now(UTC)
    expires_at = now + timedelta(minutes=settings.jwt_access_ttl_minutes)
    payload: dict[str, Any] = {
        "sub": user_id,
        "sid": session_id,
        "role": role_code,
        "typ": "access",
        "iat": int(now.timestamp()),
        "exp": int(expires_at.timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm), expires_at


def decode_access_token(token: str) -> dict[str, Any]:
    settings = get_settings()
    return jwt.decode(
        token,
        settings.jwt_secret_key,
        algorithms=[settings.jwt_algorithm],
        options={"require": ["sub", "sid", "exp", "iat", "typ"]},
    )
