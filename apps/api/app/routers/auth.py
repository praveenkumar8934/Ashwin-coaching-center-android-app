from __future__ import annotations

import json
import logging
from datetime import UTC, datetime, timedelta
from urllib.parse import urlencode, urlparse

import httpx
import jwt
from fastapi import APIRouter, BackgroundTasks, Depends, Query, Request
from fastapi.responses import HTMLResponse, RedirectResponse
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.cache import rate_limit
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
    hash_password,
    hash_token,
    normalize_indian_phone,
    verify_otp_hash,
    verify_password,
)
from app.models import AuthSession, Batch, DevicePushToken, Enquiry, OtpChallenge, ReferralCoupon, RefreshToken, Role, Student, TeacherRequest, User, UserRole
from app.schemas import (
    EmailLoginPayload,
    EmailRegisterPayload,
    GoogleLoginPayload,
    LogoutPayload,
    NeonGoogleExchangePayload,
    OtpRequestPayload,
    OtpVerifyPayload,
    RefreshPayload,
    StudentSelfProfilePayload,
    TeacherSelfProfilePayload,
)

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
    settings = get_settings()
    allowed_auds = [a.strip() for a in settings.google_client_ids.split(",") if a.strip()]
    if not allowed_auds and not settings.is_dev:
        raise AppError(503, "GOOGLE_AUTH_UNCONFIGURED", "Direct Google token login is disabled on this server.")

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
    if allowed_auds and info.get("aud") not in allowed_auds:
        raise AppError(401, "GOOGLE_AUDIENCE_MISMATCH", "Google token does not match this app's client ID.")
    if str(info.get("email_verified", "")).lower() != "true" or not info.get("email"):
        raise AppError(401, "GOOGLE_EMAIL_UNVERIFIED", "Your Google account email must be verified.")
    return info


def _verify_google_access_token(access_token: str) -> dict:
    settings = get_settings()
    allowed_auds = [a.strip() for a in settings.google_client_ids.split(",") if a.strip()]
    if not allowed_auds and not settings.is_dev:
        raise AppError(503, "GOOGLE_AUTH_UNCONFIGURED", "Direct Google token login is disabled on this server.")

    try:
        if allowed_auds:
            tok_resp = httpx.get(
                "https://oauth2.googleapis.com/tokeninfo",
                params={"access_token": access_token},
                timeout=8.0,
            )
            if tok_resp.status_code != 200:
                raise AppError(401, "GOOGLE_TOKEN_INVALID", "Invalid or expired Google Sign-In token.")
            tok_info = tok_resp.json()
            aud = tok_info.get("aud") or tok_info.get("issued_to")
            if aud not in allowed_auds:
                raise AppError(401, "GOOGLE_AUDIENCE_MISMATCH", "Google token does not match this app's client ID.")

        resp = httpx.get(
            "https://www.googleapis.com/oauth2/v3/userinfo",
            headers={"Authorization": f"Bearer {access_token}"},
            timeout=8.0,
        )
    except AppError:
        raise
    except Exception as exc:
        raise AppError(502, "GOOGLE_AUTH_UNAVAILABLE", "Could not verify Google token right now.") from exc

    if resp.status_code != 200:
        raise AppError(401, "GOOGLE_TOKEN_INVALID", "Invalid or expired Google Sign-In token.")

    info = resp.json()
    if not info.get("email_verified") or not info.get("email"):
        raise AppError(401, "GOOGLE_EMAIL_UNVERIFIED", "Your Google account email must be verified.")
    return info


@router.post("/google")
def google_login(payload: GoogleLoginPayload, request: Request, db: Session = Depends(get_db)):
    if payload.id_token:
        info = _verify_google_id_token(payload.id_token)
    elif payload.access_token:
        info = _verify_google_access_token(payload.access_token)
    else:
        raise AppError(422, "GOOGLE_TOKEN_REQUIRED", "Google id_token or access_token is required.")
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


def _public_base_url(request: Request) -> str:
    proto = request.headers.get("x-forwarded-proto") or request.url.scheme
    host = request.headers.get("x-forwarded-host") or request.headers.get("host") or request.url.netloc
    return f"{proto}://{host}".rstrip("/")


def _validate_app_redirect(app_redirect: str) -> str:
    settings = get_settings()
    parsed = urlparse(app_redirect.strip())
    scheme = parsed.scheme.lower()
    if scheme in ("ashwinstudent", "ashwinstaff"):
        return app_redirect.strip()
    if settings.is_dev and (
        scheme in ("exp", "exps")
        or (scheme in ("http", "https") and parsed.hostname in ("localhost", "127.0.0.1"))
    ):
        return app_redirect.strip()
    raise AppError(400, "INVALID_REDIRECT_URI", "Invalid app redirect URI.")


@router.get("/neon-google/start", response_class=HTMLResponse)
def neon_google_start(request: Request, app_redirect: str = Query(..., min_length=3)):
    safe_redirect = _validate_app_redirect(app_redirect)
    settings = get_settings()
    base = _public_base_url(request)
    callback_url = f"{base}/api/v1/auth/neon-google/callback?{urlencode({'app_redirect': safe_redirect})}"
    neon_social_url = f"{settings.neon_auth_url.rstrip('/')}/sign-in/social"
    html = f"""<!doctype html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sign in with Google</title></head>
<body style="font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#F7F9FC;color:#173B68;margin:0">
<div style="text-align:center;padding:24px">
  <h3>Connecting to Google via Neon Auth…</h3>
  <p id="err" style="color:#DC2626;font-size:14px"></p>
</div>
<script>
(async () => {{
  try {{
    const res = await fetch({json.dumps(neon_social_url)}, {{
      method: "POST",
      credentials: "include",
      headers: {{ "Content-Type": "application/json" }},
      body: JSON.stringify({{ provider: "google", callbackURL: {json.dumps(callback_url)} }})
    }});
    const data = await res.json();
    if (data && data.url) {{
      window.location.href = data.url;
    }} else {{
      document.getElementById("err").innerText = (data && data.message) || "Unable to start Google Sign-In.";
    }}
  }} catch (e) {{
    document.getElementById("err").innerText = "Network error starting Google Sign-In.";
  }}
}})();
</script>
</body>
</html>"""
    return HTMLResponse(content=html)


@router.get("/neon-google/callback")
def neon_google_callback(
    request: Request,
    app_redirect: str = Query(..., min_length=3),
    neon_auth_session_verifier: str | None = Query(default=None),
):
    safe_redirect = _validate_app_redirect(app_redirect)
    settings = get_settings()
    sep = "&" if "?" in safe_redirect else "?"
    try:
        params = {"neon_auth_session_verifier": neon_auth_session_verifier} if neon_auth_session_verifier else {}
        resp = httpx.get(
            f"{settings.neon_auth_url.rstrip('/')}/get-session",
            params=params,
            cookies=request.cookies,
            timeout=10.0,
        )
        if resp.status_code != 200:
            return RedirectResponse(f"{safe_redirect}{sep}{urlencode({'error': 'Google session verification failed.'})}")
        body = resp.json() or {}
        user_obj = body.get("user") if isinstance(body, dict) else None
        email = str((user_obj or {}).get("email") or "").strip().lower()
        if not email:
            return RedirectResponse(f"{safe_redirect}{sep}{urlencode({'error': 'Google account email not returned by Neon Auth.'})}")
    except Exception:
        return RedirectResponse(f"{safe_redirect}{sep}{urlencode({'error': 'Could not complete Google Sign-In with Neon Auth.'})}")

    now = datetime.now(UTC)
    short_token = jwt.encode(
        {
            "purpose": "neon_google_exchange",
            "email": email,
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=3)).timestamp()),
        },
        settings.jwt_secret_key,
        algorithm=settings.jwt_algorithm,
    )
    return RedirectResponse(f"{safe_redirect}{sep}{urlencode({'neon_token': short_token})}")


@router.post("/neon-google/exchange")
def neon_google_exchange(payload: NeonGoogleExchangePayload, request: Request, db: Session = Depends(get_db)):
    settings = get_settings()
    try:
        claims = jwt.decode(payload.token, settings.jwt_secret_key, algorithms=[settings.jwt_algorithm])
    except jwt.PyJWTError as exc:
        raise AppError(401, "NEON_TOKEN_INVALID", "Google login session expired. Please try again.") from exc

    if claims.get("purpose") != "neon_google_exchange" or not claims.get("email"):
        raise AppError(401, "NEON_TOKEN_INVALID", "Invalid Google login exchange token.")

    email = str(claims["email"]).strip().lower()
    user = db.scalar(select(User).where(func.lower(User.email) == email))
    if not user:
        if payload.allow_student_signup:
            guessed_name = email.split("@")[0].replace(".", " ").title()
            user = _create_pending_user(db, role_code="student", full_name=guessed_name, email=email)
        elif payload.allow_teacher_signup:
            guessed_name = email.split("@")[0].replace(".", " ").title()
            user = _create_pending_user(db, role_code="teacher", full_name=guessed_name, email=email)
        else:
            raise AppError(
                404,
                "USER_NOT_FOUND",
                f"No Ashwin Coaching Center account is linked to {email}. Contact Admin or create an account.",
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
        audit_action="auth.neon_google_login_succeeded",
    )
    return ok(data, request)


def _create_pending_user(
    db: Session,
    *,
    role_code: str,
    full_name: str,
    email: str | None = None,
    phone: str | None = None,
    password: str | None = None,
) -> User:
    role = db.scalar(select(Role).where(Role.code == role_code))
    if not role:
        raise AppError(500, "ROLE_MISSING", f"{role_code} role is not seeded.")
    uid = new_uuid7()
    user = User(
        id=uid,
        full_name=full_name.strip() or f"New {role_code.title()}",
        email=email.strip().lower() if email else None,
        phone=phone or f"pending-{uid[:12]}",
        password_hash=hash_password(password) if password else None,
        status="active",
    )
    db.add(user)
    db.flush()
    db.add(UserRole(user_id=user.id, role_id=role.id, is_active=True))
    db.flush()
    return user


@router.post("/email/login")
def email_login(
    payload: EmailLoginPayload,
    request: Request,
    _: None = Depends(rate_limit("auth_login", 20, 300)),
    db: Session = Depends(get_db),
):
    email = payload.email.strip().lower()
    user = db.scalar(select(User).where(func.lower(User.email) == email))
    if not user:
        raise AppError(401, "INVALID_CREDENTIALS", "Invalid email or password.")
    if user.status != "active":
        raise AppError(403, "ACCOUNT_INACTIVE", "Account unavailable.")
    if not user.password_hash or not verify_password(payload.password, user.password_hash):
        raise AppError(401, "INVALID_CREDENTIALS", "Invalid email or password.")

    data = _issue_user_session(
        db,
        user,
        device_id=payload.device_id,
        device_name=payload.device_name,
        client_type=payload.client_type,
        request=request,
        audit_action="auth.email_login_succeeded",
    )
    return ok(data, request)


@router.post("/email/register", status_code=201)
def email_register_student(
    payload: EmailRegisterPayload,
    request: Request,
    background_tasks: BackgroundTasks,
    _: None = Depends(rate_limit("auth_register", 10, 300)),
    db: Session = Depends(get_db),
):
    from app.services.notifications import dispatch_notifications

    email = payload.email.strip().lower()
    if db.scalar(select(User).where(func.lower(User.email) == email)):
        raise AppError(409, "EMAIL_EXISTS", "An account with this email already exists. Please sign in.")

    norm_phone: str | None = None
    if payload.phone and payload.phone.strip():
        norm_phone = normalize_indian_phone(payload.phone)
        if not norm_phone:
            raise AppError(422, "INVALID_PHONE", "Enter a valid 10-digit Indian mobile number.")
        if db.scalar(select(User).where(User.phone == norm_phone)):
            raise AppError(409, "PHONE_EXISTS", "An account with this mobile number already exists.")

    norm_parent_phone: str | None = None
    if payload.parent_phone and payload.parent_phone.strip():
        norm_parent_phone = normalize_indian_phone(payload.parent_phone)
        if not norm_parent_phone:
            raise AppError(422, "INVALID_PHONE", "Enter a valid 10-digit parent mobile number.")

    user = _create_pending_user(
        db,
        role_code=payload.account_role,
        full_name=payload.full_name,
        email=email,
        phone=norm_phone,
        password=payload.password,
    )

    if payload.account_role == "student" and payload.target_grade:
        enq = Enquiry(
            user_id=user.id,
            student_name=payload.full_name.strip(),
            phone=norm_phone or "",
            email=email,
            target_grade=payload.target_grade.strip(),
            preferred_batch_id=payload.preferred_batch_id,
            parent_name=payload.parent_name.strip() if payload.parent_name else None,
            parent_phone=norm_parent_phone,
            school_name=payload.school_name.strip() if payload.school_name else None,
            status="pending_approval",
        )
        db.add(enq)
        db.flush()

        admin_ids = list(
            db.scalars(
                select(User.id)
                .join(UserRole, UserRole.user_id == User.id)
                .join(Role, Role.id == UserRole.role_id)
                .where(User.status == "active", Role.code.in_(["admin", "owner"]))
            ).all()
        )
        dispatch_notifications(
            db,
            title="New Student Admission Request",
            body=f"{enq.student_name} ({enq.target_grade}) requested admission approval.",
            category="announcement",
            severity="warning",
            recipients=[(uid, "admin", None) for uid in admin_ids],
            sender_id=user.id,
            sender_name=enq.student_name,
            sender_role="student",
            entity_type="enquiry",
            entity_id=enq.id,
            background_tasks=background_tasks,
        )

    if payload.referral_code and payload.referral_code.strip():
        clean_ref = payload.referral_code.strip().upper()
        coupon = db.scalar(
            select(ReferralCoupon).where(
                func.upper(ReferralCoupon.code) == clean_ref,
                ReferralCoupon.is_active.is_(True),
            )
        )
        if not coupon:
            raise AppError(404, "COUPON_INVALID", "Referral code is invalid or inactive.")
        coupon.used_count += 1

    data = _issue_user_session(
        db,
        user,
        device_id=payload.device_id,
        device_name=payload.device_name,
        client_type=payload.client_type,
        request=request,
        audit_action="auth.email_student_registered",
    )
    return ok(data, request)


@router.get("/verify-referral")
def verify_referral_code(
    request: Request,
    code: str = Query(min_length=3, max_length=32),
    db: Session = Depends(get_db),
):
    clean_code = code.strip().upper()
    coupon = db.scalar(
        select(ReferralCoupon).where(
            func.upper(ReferralCoupon.code) == clean_code,
            ReferralCoupon.is_active.is_(True),
        )
    )
    if not coupon:
        raise AppError(404, "COUPON_INVALID", "Referral code not found or inactive.")

    referrer_name = "Ashwin Coaching Institute"
    if coupon.referrer_student_id:
        st = db.get(Student, coupon.referrer_student_id)
        if st:
            referrer_name = st.full_name

    return ok(
        {
            "valid": True,
            "code": coupon.code,
            "referrer_name": referrer_name,
            "discount_percent": coupon.discount_percent,
        },
        request,
    )


@router.get("/public-batches")
def public_batches(request: Request, db: Session = Depends(get_db)):
    rows = db.scalars(select(Batch).where(Batch.status == "active").order_by(Batch.grade_name.asc(), Batch.name.asc())).all()
    return ok(
        [{"id": b.id, "code": b.code, "name": b.name, "grade_name": b.grade_name} for b in rows],
        request,
    )


@router.post("/student/self-profile", status_code=201)
def submit_student_self_profile(
    payload: StudentSelfProfilePayload,
    request: Request,
    background_tasks: BackgroundTasks,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    from app.services.notifications import dispatch_notifications

    if ctx.role_code != "student":
        raise AppError(403, "FORBIDDEN", "Only student accounts can submit a student admission profile.")

    norm_phone = normalize_indian_phone(payload.phone)
    if not norm_phone:
        raise AppError(422, "INVALID_PHONE", "Enter a valid 10-digit Indian mobile number.")

    conflict = db.scalar(select(User).where(User.phone == norm_phone, User.id != ctx.user.id))
    if conflict:
        raise AppError(409, "PHONE_EXISTS", "This mobile number is already linked to another account.")

    norm_parent_phone = None
    if payload.parent_phone and payload.parent_phone.strip():
        norm_parent_phone = normalize_indian_phone(payload.parent_phone)
        if not norm_parent_phone:
            raise AppError(422, "INVALID_PHONE", "Enter a valid 10-digit parent mobile number.")

    ctx.user.full_name = payload.full_name.strip()
    ctx.user.phone = norm_phone

    existing = db.scalar(
        select(Enquiry).where(Enquiry.user_id == ctx.user.id, Enquiry.status.in_(["pending_approval", "rejected", "new"]))
    )
    if existing:
        existing.student_name = payload.full_name.strip()
        existing.phone = norm_phone
        existing.email = ctx.user.email
        existing.target_grade = payload.target_grade.strip()
        existing.preferred_batch_id = payload.preferred_batch_id
        existing.parent_name = payload.parent_name.strip() if payload.parent_name else None
        existing.parent_phone = norm_parent_phone
        existing.school_name = payload.school_name.strip() if payload.school_name else None
        existing.address = payload.address.strip() if payload.address else None
        existing.rejection_reason = None
        existing.status = "pending_approval"
        enq = existing
    else:
        enq = Enquiry(
            user_id=ctx.user.id,
            student_name=payload.full_name.strip(),
            phone=norm_phone,
            email=ctx.user.email,
            target_grade=payload.target_grade.strip(),
            preferred_batch_id=payload.preferred_batch_id,
            parent_name=payload.parent_name.strip() if payload.parent_name else None,
            parent_phone=norm_parent_phone,
            school_name=payload.school_name.strip() if payload.school_name else None,
            address=payload.address.strip() if payload.address else None,
            status="pending_approval",
        )
        db.add(enq)
    db.flush()

    admin_ids = list(
        db.scalars(
            select(User.id)
            .join(UserRole, UserRole.user_id == User.id)
            .join(Role, Role.id == UserRole.role_id)
            .where(User.status == "active", Role.code.in_(["admin", "owner"]))
        ).all()
    )
    dispatch_notifications(
        db,
        title="New Student Admission Request",
        body=f"{enq.student_name} ({enq.target_grade}) requested admission approval.",
        category="announcement",
        severity="warning",
        recipients=[(uid, "admin", None) for uid in admin_ids],
        sender_id=ctx.user.id,
        sender_name=enq.student_name,
        sender_role="student",
        entity_type="enquiry",
        entity_id=enq.id,
        background_tasks=background_tasks,
    )
    write_audit(db, action="student.self_profile_submitted", entity_type="enquiry", entity_id=enq.id, actor=ctx.user, actor_role=ctx.role_code, request=request)
    db.commit()

    return ok(
        {
            "enquiry_id": enq.id,
            "admission_status": "pending_approval",
            "user": serialize_user(db, ctx.user),
        },
        request,
    )


@router.post("/teacher/self-profile", status_code=201)
def submit_teacher_self_profile(
    payload: TeacherSelfProfilePayload,
    request: Request,
    background_tasks: BackgroundTasks,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    from app.services.notifications import dispatch_notifications

    if ctx.role_code != "teacher":
        raise AppError(403, "FORBIDDEN", "Only teacher accounts can submit a teacher profile.")

    norm_phone = normalize_indian_phone(payload.phone)
    if not norm_phone:
        raise AppError(422, "INVALID_PHONE", "Enter a valid 10-digit Indian mobile number.")

    conflict = db.scalar(select(User).where(User.phone == norm_phone, User.id != ctx.user.id))
    if conflict:
        raise AppError(409, "PHONE_EXISTS", "This mobile number is already linked to another account.")

    ctx.user.full_name = payload.full_name.strip()
    ctx.user.phone = norm_phone

    existing = db.scalar(select(TeacherRequest).where(TeacherRequest.user_id == ctx.user.id))
    if existing:
        existing.full_name = payload.full_name.strip()
        existing.phone = norm_phone
        existing.email = ctx.user.email
        existing.designation = payload.designation.strip()
        existing.subjects = payload.subjects.strip()
        existing.qualification = payload.qualification.strip() if payload.qualification else None
        existing.experience_years = payload.experience_years.strip() if payload.experience_years else None
        existing.rejection_reason = None
        existing.status = "pending_approval"
        tr = existing
    else:
        tr = TeacherRequest(
            user_id=ctx.user.id,
            full_name=payload.full_name.strip(),
            phone=norm_phone,
            email=ctx.user.email,
            designation=payload.designation.strip(),
            subjects=payload.subjects.strip(),
            qualification=payload.qualification.strip() if payload.qualification else None,
            experience_years=payload.experience_years.strip() if payload.experience_years else None,
            status="pending_approval",
        )
        db.add(tr)
    db.flush()

    admin_ids = list(
        db.scalars(
            select(User.id)
            .join(UserRole, UserRole.user_id == User.id)
            .join(Role, Role.id == UserRole.role_id)
            .where(User.status == "active", Role.code.in_(["admin", "owner"]))
        ).all()
    )
    dispatch_notifications(
        db,
        title="New Teacher Join Request",
        body=f"{tr.full_name} ({tr.subjects}) requested teacher portal access.",
        category="announcement",
        severity="warning",
        recipients=[(uid, "admin", None) for uid in admin_ids],
        sender_id=ctx.user.id,
        sender_name=tr.full_name,
        sender_role="teacher",
        entity_type="teacher_request",
        entity_id=tr.id,
        background_tasks=background_tasks,
    )
    write_audit(db, action="teacher.self_profile_submitted", entity_type="teacher_request", entity_id=tr.id, actor=ctx.user, actor_role=ctx.role_code, request=request)
    db.commit()

    return ok(
        {
            "request_id": tr.id,
            "admission_status": "pending_approval",
            "user": serialize_user(db, ctx.user),
        },
        request,
    )


def _as_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)


@router.post("/otp/request")
def request_otp(
    payload: OtpRequestPayload,
    request: Request,
    _: None = Depends(rate_limit("auth_otp", 10, 300)),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    phone = normalize_indian_phone(payload.phone)
    if not phone:
        raise AppError(422, "INVALID_PHONE", "Enter a valid 10-digit Indian mobile number.")

    user = db.scalar(select(User).where(User.phone == phone))
    if not user:
        if payload.allow_student_signup:
            user = _create_pending_user(db, role_code="student", full_name="New Student", phone=phone)
            db.commit()
        else:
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
    if settings.is_dev:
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
    session_user_id: str | None = None
    if payload.refresh_token:
        rt = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == hash_token(payload.refresh_token)))
        if rt:
            session = db.get(AuthSession, rt.session_id)
            if session:
                session_user_id = session.user_id
                if session.revoked_at is None:
                    session.revoked_at = now
                    session.revoked_reason = "user_logout"
    if payload.push_token and session_user_id:
        pt = db.scalar(
            select(DevicePushToken).where(
                DevicePushToken.expo_push_token == payload.push_token,
                DevicePushToken.user_id == session_user_id,
            )
        )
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
