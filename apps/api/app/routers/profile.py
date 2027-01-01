from __future__ import annotations

from datetime import UTC, datetime
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, Request
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import AuthContext, get_auth_context, serialize_user, write_audit
from app.core.exceptions import AppError
from app.core.responses import ok
from app.core.security import hash_password, normalize_indian_phone, verify_password
from app.models import AuthSession, DevicePushToken, Enquiry, Role, StaffProfile, Student, User, UserRole
from app.schemas import ChangePasswordPayload, ProfileUpdatePayload, PushTokenDeletePayload, PushTokenPayload

router = APIRouter(prefix="/api/v1", tags=["Profile & Push Tokens"])


@router.patch("/profile")
def update_profile(
    payload: ProfileUpdatePayload,
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    if payload.full_name is not None:
        ctx.user.full_name = payload.full_name.strip()
    if payload.email is not None:
        clean_email = str(payload.email).lower().strip()
        if clean_email != (ctx.user.email or "").lower():
            if ctx.role_code == "student":
                raise AppError(403, "EMAIL_CHANGE_FORBIDDEN", "Students cannot change their registered email address.")
            if not ctx.user.password_hash:
                raise AppError(403, "EMAIL_CHANGE_FORBIDDEN", "Contact Admin to update your OAuth-linked email.")
            if not payload.current_password or not verify_password(payload.current_password, ctx.user.password_hash):
                raise AppError(401, "INVALID_CREDENTIALS", "Current password is required to change your email.")
            existing_email = db.scalar(
                select(User).where(func.lower(User.email) == clean_email, User.id != ctx.user.id)
            )
            if existing_email:
                raise AppError(409, "EMAIL_EXISTS", "This email is already used by another account.")
            ctx.user.email = clean_email
    if payload.phone is not None and payload.phone.strip():
        norm_phone = normalize_indian_phone(payload.phone)
        if not norm_phone:
            raise AppError(422, "INVALID_PHONE", "Enter a valid 10-digit Indian mobile number.")
        existing_phone = db.scalar(
            select(User).where(User.phone == norm_phone, User.id != ctx.user.id)
        )
        if existing_phone:
            raise AppError(409, "PHONE_EXISTS", "This mobile number is already used by another account.")
        ctx.user.phone = norm_phone
    if payload.preferred_language is not None:
        ctx.user.preferred_language = payload.preferred_language
    if payload.avatar_url is not None:
        raw_avatar = payload.avatar_url.strip()
        if raw_avatar:
            parsed_av = urlparse(raw_avatar)
            if parsed_av.scheme.lower() not in ("http", "https", "data"):
                raise AppError(422, "INVALID_AVATAR_URL", "Avatar URL must use http, https, or data URI.")
            ctx.user.avatar_url = raw_avatar
        else:
            ctx.user.avatar_url = None

    student = db.scalar(select(Student).where(Student.user_id == ctx.user.id))
    if student:
        if payload.full_name is not None:
            student.full_name = ctx.user.full_name
        if payload.grade_name is not None and payload.grade_name.strip():
            student.grade_name = payload.grade_name.strip()

    enq = db.scalar(
        select(Enquiry).where(Enquiry.user_id == ctx.user.id).order_by(Enquiry.created_at.desc())
    )
    if enq:
        if payload.full_name is not None:
            enq.student_name = ctx.user.full_name
        if payload.email is not None:
            enq.email = ctx.user.email
        if payload.phone is not None and payload.phone.strip():
            enq.phone = ctx.user.phone
        if payload.grade_name is not None and payload.grade_name.strip():
            enq.target_grade = payload.grade_name.strip()
        if payload.parent_name is not None:
            enq.parent_name = payload.parent_name.strip() or None
        if payload.parent_phone is not None:
            if payload.parent_phone.strip():
                norm_pp = normalize_indian_phone(payload.parent_phone)
                if not norm_pp:
                    raise AppError(422, "INVALID_PHONE", "Enter a valid 10-digit parent mobile number.")
                enq.parent_phone = norm_pp
            else:
                enq.parent_phone = None
        if payload.school_name is not None:
            enq.school_name = payload.school_name.strip() or None
        if payload.address is not None:
            enq.address = payload.address.strip() or None
    elif student and any(
        v is not None for v in (payload.parent_name, payload.parent_phone, payload.school_name, payload.address)
    ):
        norm_pp: str | None = None
        if payload.parent_phone and payload.parent_phone.strip():
            norm_pp = normalize_indian_phone(payload.parent_phone)
            if not norm_pp:
                raise AppError(422, "INVALID_PHONE", "Enter a valid 10-digit parent mobile number.")
        db.add(
            Enquiry(
                user_id=ctx.user.id,
                student_name=student.full_name,
                phone="" if ctx.user.phone.startswith("pending-") else ctx.user.phone,
                email=ctx.user.email,
                target_grade=student.grade_name,
                parent_name=payload.parent_name.strip() if payload.parent_name else None,
                parent_phone=norm_pp,
                school_name=payload.school_name.strip() if payload.school_name else None,
                address=payload.address.strip() if payload.address else None,
                status="converted",
            )
        )

    staff = db.scalar(select(StaffProfile).where(StaffProfile.user_id == ctx.user.id))
    if staff:
        if payload.designation is not None and payload.designation.strip():
            staff.designation = payload.designation.strip()

    db.commit()
    return ok(serialize_user(db, ctx.user), request)


@router.post("/profile/change-password")
def change_password(
    payload: ChangePasswordPayload,
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    if not ctx.user.password_hash:
        raise AppError(400, "NO_PASSWORD_SET", "This account uses Google Sign-In and does not have a password.")
    if not verify_password(payload.current_password, ctx.user.password_hash):
        raise AppError(401, "INVALID_PASSWORD", "Current password is incorrect.")
    ctx.user.password_hash = hash_password(payload.new_password)
    db.commit()
    return ok({"changed": True}, request)


@router.post("/users/me/push-tokens")
def register_push_token(
    payload: PushTokenPayload,
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    existing = db.scalar(select(DevicePushToken).where(DevicePushToken.expo_push_token == payload.expo_push_token))
    now = datetime.now(UTC)
    if existing:
        existing.user_id = ctx.user.id
        existing.device_id = payload.device_id
        existing.platform = payload.platform
        existing.is_active = True
        existing.last_seen_at = now
    else:
        db.add(
            DevicePushToken(
                user_id=ctx.user.id,
                expo_push_token=payload.expo_push_token,
                device_id=payload.device_id,
                platform=payload.platform,
                is_active=True,
                last_seen_at=now,
            )
        )
    db.commit()
    return ok({"registered": True}, request)


@router.delete("/users/me/push-tokens")
def unregister_push_token(
    payload: PushTokenDeletePayload,
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    existing = db.scalar(
        select(DevicePushToken).where(
            DevicePushToken.expo_push_token == payload.expo_push_token,
            DevicePushToken.user_id == ctx.user.id,
        )
    )
    if existing:
        existing.is_active = False
        db.commit()
    return ok({"removed": True}, request)


@router.delete("/profile/me")
def delete_my_account(
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    if ctx.role_code == "owner":
        other_owner = db.scalar(
            select(User.id)
            .join(UserRole, UserRole.user_id == User.id)
            .join(Role, Role.id == UserRole.role_id)
            .where(Role.code == "owner", User.status == "active", User.id != ctx.user.id)
        )
        if not other_owner:
            raise AppError(
                400,
                "OWNER_DELETE_BLOCKED",
                "Please assign another Owner before deleting the primary institute Owner account.",
            )

    now = datetime.now(UTC)
    for sess in db.scalars(select(AuthSession).where(AuthSession.user_id == ctx.user.id, AuthSession.revoked_at.is_(None))).all():
        sess.revoked_at = now
    for tok in db.scalars(select(DevicePushToken).where(DevicePushToken.user_id == ctx.user.id, DevicePushToken.is_active.is_(True))).all():
        tok.is_active = False

    student = db.scalar(select(Student).where(Student.user_id == ctx.user.id))
    if student:
        student.status = "inactive"
    staff = db.scalar(select(StaffProfile).where(StaffProfile.user_id == ctx.user.id))
    if staff:
        staff.status = "inactive"

    write_audit(
        db,
        action="profile.delete_account",
        entity_type="user",
        entity_id=ctx.user.id,
        actor=ctx.user,
        actor_role=ctx.role_code,
        request=request,
    )

    ctx.user.status = "deactivated"
    ctx.user.full_name = "Deleted User"
    ctx.user.email = f"deleted-{ctx.user.id}@deleted.local"
    ctx.user.phone = f"del-{ctx.user.id[:16]}"
    ctx.user.avatar_url = None
    ctx.user.password_hash = None
    db.commit()
    return ok({"deleted": True}, request)
