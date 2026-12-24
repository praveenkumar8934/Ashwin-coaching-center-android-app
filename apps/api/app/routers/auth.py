from __future__ import annotations

import logging
from datetime import UTC, datetime, timedelta

import httpx
from fastapi import APIRouter, Depends, Request
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.core.deps import AuthContext, get_auth_context, serialize_user, write_audit
from app.core.exceptions import AppError
from app.core.ids import new_uuid7
from app.core.responses import ok
from app.core.security import (
    create_access_token,
    generate_opaque_token,
    generate_otp_code,
    hash_otp,
    hash_token,
    normalize_indian_phone,
    verify_otp_hash,
)
from app.models import AuthSession, DevicePushToken, OtpChallenge, RefreshToken, User
from app.schemas import GoogleLoginPayload, LogoutPayload, OtpRequestPayload, OtpVerifyPayload, RefreshPayload

logger = logging.getLogger("coachingos.auth")
router = APIRouter(prefix="/api/v1/auth", tags=["Authentication (Mobile + OTP)"])


def _issue_user_session(
    db: Session,
    user: User,
    *,
    device_id: str,
    device_name: str,
    client_type: str,
    request: Request,
    audit_action: str,
) -> dict:
    settings = get_settings()
    now = datetime.now(UTC)
    user.last_login_at = now
    user_dict = serialize_user(db, user)

    session = AuthSession(
        user_id=user.id,
        token_family_id=new_uuid7(),
        client_type=client_type,
        device_id=device_id,
        device_name=device_name,
        ip_address=request.client.host if request.client else None,
        last_used_at=now,
        expires_at=now + timedelta(days=settings.refresh_token_ttl_days),
    )
    db.add(session)
    db.flush()

    raw_refresh = generate_opaque_token()
    db.add(RefreshToken(session_id=session.id, token_hash=hash_token(raw_refresh), expires_at=session.expires_at))

    access_token, access_expires_at = create_access_token(
        user_id=user.id,
        session_id=session.id,
        role_code=user_dict["role_code"],
    )
    write_audit(
        db,
        action=audit_action,
        entity_type="auth_session",
        entity_id=session.id,
        actor=user,
        actor_role=user_dict["role_code"],
        request=request,
        after_json={"device_name": device_name},
    )
    db.commit()

    return {
        "access_token": access_token,
        "access_token_expires_at": access_expires_at.isoformat().replace("+00:00", "Z"),
        "refresh_token": raw_refresh,
        "session_id": session.id,
        "user": user_dict,
    }


def _verify_google_id_token(id_token: str) -> dict:
    try:
        resp = httpx.get(
            "https://oauth2.googleapis.com/tokeninfo",
            params={"id_token": id_token},
            timeout=8.0,
        )
    except Exception as exc:
        raise AppError(502, "GOOGLE_AUTH_UNAVAILABLE", "Could not verify Google token right now.") from exc

    if resp.status_code != 200:
        raise AppError(401, "GOOGLE_TOKEN_INVALID", "Invalid or expired Google Sign-In token.")

    info = resp.json()
    settings = get_settings()
    allowed_auds = [a.strip() for a in settings.google_client_ids.split(",") if a.strip()]
    if allowed_auds and info.get("aud") not in allowed_auds:
        raise AppError(401, "GOOGLE_AUDIENCE_MISMATCH", "Google token does not match this app's client ID.")
    if str(info.get("email_verified", "")).lower() != "true" or not info.get("email"):
        raise AppError(401, "GOOGLE_EMAIL_UNVERIFIED", "Your Google account email must be verified.")
    return info


@router.post("/google")
def google_login(payload: GoogleLoginPayload, request: Request, db: Session = Depends(get_db)):
    info = _verify_google_id_token(payload.id_token)
    email = str(info["email"]).strip().lower()

    user = db.scalar(select(User).where(func.lower(User.email) == email))
    if not user:
        raise AppError(
            404,
            "USER_NOT_FOUND",
            f"No Ashwin Coaching Center account is linked to {email}. Contact Admin to link your email or sign in with Mobile OTP.",
        )
    if user.status != "active":
        raise AppError(403, "ACCOUNT_INACTIVE", "Account unavailable.")

    data = _issue_user_session(
        db,
        user,
        device_id=payload.device_id,
        device_name=payload.device_name,
        client_type=payload.client_type,
        request=request,
        audit_action="auth.google_login_succeeded",
    )
    return ok(data, request)


def _as_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)


@router.post("/otp/request")
def request_otp(payload: OtpRequestPayload, request: Request, db: Session = Depends(get_db)):
    settings = get_settings()
    phone = normalize_indian_phone(payload.phone)
    if not phone:
        raise AppError(422, "INVALID_PHONE", "Enter a valid 10-digit Indian mobile number.")

    user = db.scalar(select(User).where(User.phone == phone))
    if not user:
        raise AppError(404, "USER_NOT_FOUND", "No registered account found for this mobile number. Contact Ashwin Coaching Center.")
    if user.status != "active":
        raise AppError(403, "ACCOUNT_INACTIVE", "This account is suspended or deactivated.")

    now = datetime.now(UTC)
    recent = db.scalar(
        select(OtpChallenge)
        .where(OtpChallenge.phone == phone, OtpChallenge.purpose == payload.purpose)
        .order_by(OtpChallenge.created_at.desc())
    )
    if recent and (now - _as_utc(recent.created_at)).total_seconds() < settings.otp_resend_seconds:
        wait = int(settings.otp_resend_seconds - (now - _as_utc(recent.created_at)).total_seconds())
        raise AppError(429, "OTP_RATE_LIMITED", f"Please wait {max(1, wait)}s before requesting another OTP.")

    code = generate_otp_code()
    db.add(
        OtpChallenge(
            phone=phone,
            purpose=payload.purpose,
            code_hash=hash_otp(phone, code),
            attempts=0,
            max_attempts=settings.otp_max_attempts,
            expires_at=now + timedelta(seconds=settings.otp_ttl_seconds),
        )
    )
    write_audit(db, action="auth.otp_requested", entity_type="user", entity_id=user.id, actor=user, request=request, after_json={"purpose": payload.purpose})
    db.commit()

    # In production, plug SMS/WhatsApp provider (MSG91 / Gupshup / Meta Cloud API) here.
    logger.warning("[OTP DISPATCH] %s -> %s", phone, code)

    data: dict = {
        "phone": phone,
        "expires_in_seconds": settings.otp_ttl_seconds,
        "resend_after_seconds": settings.otp_resend_seconds,
        "message": f"A 6-digit verification code has been sent to {phone}.",
    }
    if settings.is_dev:
        data["dev_otp_code"] = code
    return ok(data, request)


@router.post("/otp/verify")
def verify_otp(payload: OtpVerifyPayload, request: Request, db: Session = Depends(get_db)):
    settings = get_settings()
    phone = normalize_indian_phone(payload.phone)
    if not phone:
        raise AppError(422, "INVALID_PHONE", "Enter a valid 10-digit Indian mobile number.")

    now = datetime.now(UTC)
    challenge = db.scalar(
        select(OtpChallenge)
        .where(
            OtpChallenge.phone == phone,
            OtpChallenge.consumed_at.is_(None),
        )
        .order_by(OtpChallenge.created_at.desc())
    )
    if not challenge or _as_utc(challenge.expires_at) <= now:
        raise AppError(400, "OTP_EXPIRED", "OTP expired or not found. Please request a new code.")

    if challenge.attempts >= challenge.max_attempts:
        raise AppError(429, "OTP_MAX_ATTEMPTS", "Too many incorrect attempts. Please request a new OTP.")

    if not verify_otp_hash(phone, payload.code, challenge.code_hash):
        challenge.attempts += 1
        db.commit()
        remaining = max(0, challenge.max_attempts - challenge.attempts)
        raise AppError(401, "OTP_INVALID", f"Incorrect OTP. {remaining} attempt(s) remaining.")

    user = db.scalar(select(User).where(User.phone == phone))
    if not user or user.status != "active":
        raise AppError(403, "ACCOUNT_INACTIVE", "Account unavailable.")

    challenge.consumed_at = now
    data = _issue_user_session(
        db,
        user,
        device_id=payload.device_id,
        device_name=payload.device_name,
        client_type=payload.client_type,
        request=request,
        audit_action="auth.otp_login_succeeded",
    )
    return ok(data, request)


@router.post("/refresh")
def refresh_tokens(payload: RefreshPayload, request: Request, db: Session = Depends(get_db)):
    settings = get_settings()
    token_rec = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == hash_token(payload.refresh_token)))
    now = datetime.now(UTC)
    if not token_rec:
        raise AppError(401, "REFRESH_INVALID", "Invalid refresh token.")

    session = db.get(AuthSession, token_rec.session_id)
    if not session or session.revoked_at is not None or _as_utc(session.expires_at) <= now:
        raise AppError(401, "SESSION_EXPIRED", "Session expired or revoked.")

    if token_rec.is_used:
        db.execute(
            update(AuthSession)
            .where(AuthSession.token_family_id == session.token_family_id, AuthSession.revoked_at.is_(None))
            .values(revoked_at=now, revoked_reason="refresh_token_reuse_detected")
        )
        write_audit(db, action="auth.security_token_reuse", entity_type="auth_session", entity_id=session.id, request=request)
        db.commit()
        raise AppError(401, "SESSION_COMPROMISED", "Security alert: session revoked due to token reuse.")

    user = db.get(User, session.user_id)
    if not user or user.status != "active":
        raise AppError(401, "USER_INACTIVE", "Account unavailable.")

    new_raw = generate_opaque_token()
    new_rt = RefreshToken(
        session_id=session.id,
        token_hash=hash_token(new_raw),
        expires_at=now + timedelta(days=settings.refresh_token_ttl_days),
    )
    db.add(new_rt)
    db.flush()

    token_rec.is_used = True
    token_rec.replaced_by_id = new_rt.id
    session.last_used_at = now
    session.expires_at = new_rt.expires_at

    user_dict = serialize_user(db, user)
    access_token, access_expires_at = create_access_token(
        user_id=user.id,
        session_id=session.id,
        role_code=user_dict["role_code"],
    )
    db.commit()

    return ok(
        {
            "access_token": access_token,
            "access_token_expires_at": access_expires_at.isoformat().replace("+00:00", "Z"),
            "refresh_token": new_raw,
            "session_id": session.id,
            "user": user_dict,
        },
        request,
    )


@router.post("/logout")
def logout(payload: LogoutPayload, request: Request, db: Session = Depends(get_db)):
    now = datetime.now(UTC)
    if payload.refresh_token:
        rt = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == hash_token(payload.refresh_token)))
        if rt:
            session = db.get(AuthSession, rt.session_id)
            if session and session.revoked_at is None:
                session.revoked_at = now
                session.revoked_reason = "user_logout"
    if payload.push_token:
        pt = db.scalar(select(DevicePushToken).where(DevicePushToken.expo_push_token == payload.push_token))
        if pt:
            pt.is_active = False
    db.commit()
    return ok({"logged_out": True}, request)


@router.get("/me")
def me(request: Request, ctx: AuthContext = Depends(get_auth_context), db: Session = Depends(get_db)):
    return ok({"user": serialize_user(db, ctx.user), "session_id": ctx.session.id}, request)


@router.get("/sessions")
def list_sessions(request: Request, ctx: AuthContext = Depends(get_auth_context), db: Session = Depends(get_db)):
    now = datetime.now(UTC)
    rows = db.scalars(
        select(AuthSession)
        .where(AuthSession.user_id == ctx.user.id, AuthSession.revoked_at.is_(None), AuthSession.expires_at > now)
        .order_by(AuthSession.last_used_at.desc())
    ).all()
    items = [
        {
            "id": s.id,
            "client_type": s.client_type,
            "device_name": s.device_name,
            "ip_address": s.ip_address,
            "is_current": s.id == ctx.session.id,
            "last_used_at": _as_utc(s.last_used_at).isoformat().replace("+00:00", "Z"),
            "created_at": _as_utc(s.created_at).isoformat().replace("+00:00", "Z"),
        }
        for s in rows
    ]
    return ok(items, request)


@router.delete("/sessions/{session_id}")
def revoke_session(session_id: str, request: Request, ctx: AuthContext = Depends(get_auth_context), db: Session = Depends(get_db)):
    session = db.get(AuthSession, session_id)
    if not session or session.user_id != ctx.user.id:
        raise AppError(404, "SESSION_NOT_FOUND", "Session not found.")
    if session.id == ctx.session.id:
        raise AppError(400, "CANNOT_REVOKE_CURRENT", "Use Sign Out to end your current session.")
    session.revoked_at = datetime.now(UTC)
    session.revoked_reason = "revoked_by_user"
    db.commit()
    return ok({"revoked": True}, request)
