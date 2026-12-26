from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime

import jwt
from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.core.database import get_db
from app.core.exceptions import AppError
from app.core.security import decode_access_token
from app.models import (
    AuditLog,
    AuthSession,
    Batch,
    Enquiry,
    Guardian,
    Role,
    RolePermission,
    StaffProfile,
    Student,
    StudentGuardian,
    TeacherRequest,
    User,
    UserRole,
)

bearer_scheme = HTTPBearer(auto_error=False)


@dataclass
class AuthContext:
    user: User
    session: AuthSession
    role_code: str
    role_name: str
    data_scope: str
    permissions: list[str]
    admission_status: str = "approved"


def _as_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)


def get_linked_children(db: Session, user_id: str) -> list[dict]:
    guardian = db.scalar(select(Guardian).where(Guardian.user_id == user_id))
    if not guardian:
        return []
    rows = db.execute(
        select(Student, Batch, StudentGuardian.relationship)
        .join(StudentGuardian, StudentGuardian.student_id == Student.id)
        .outerjoin(Batch, Batch.id == Student.batch_id)
        .where(StudentGuardian.guardian_id == guardian.id, StudentGuardian.is_active.is_(True))
        .order_by(Student.full_name.asc())
    ).all()
    return [
        {
            "id": st.id,
            "admission_number": st.admission_number,
            "full_name": st.full_name,
            "grade_name": st.grade_name,
            "batch_name": b.name if b else "Unassigned",
            "relationship": rel,
        }
        for st, b, rel in rows
    ]


def serialize_user(db: Session, user: User) -> dict:
    ur = (
        db.execute(
            select(UserRole)
            .options(
                joinedload(UserRole.role)
                .joinedload(Role.role_permissions)
                .joinedload(RolePermission.permission)
            )
            .where(UserRole.user_id == user.id, UserRole.is_active.is_(True))
        )
        .unique()
        .scalars()
        .first()
    )
    if not ur:
        raise AppError(403, "ROLE_NOT_ASSIGNED", "No active role assigned to this account.")
    role = ur.role
    perms = sorted({rp.permission.code for rp in role.role_permissions})
    linked_children = get_linked_children(db, user.id) if role.code == "parent" else []

    profile_details: dict[str, str | None] | None = None
    admission_status = "approved"
    if role.code == "student":
        active_st = db.scalar(select(Student).where(Student.user_id == user.id, Student.status == "active"))
        latest_enq = db.scalar(
            select(Enquiry).where(Enquiry.user_id == user.id).order_by(Enquiry.created_at.desc())
        )
        if active_st:
            admission_status = "approved"
            batch_obj = db.get(Batch, active_st.batch_id) if active_st.batch_id else None
            profile_details = {
                "grade_name": active_st.grade_name,
                "admission_number": active_st.admission_number,
                "batch_name": batch_obj.name if batch_obj else None,
                "parent_name": latest_enq.parent_name if latest_enq else None,
                "parent_phone": latest_enq.parent_phone if latest_enq else None,
                "school_name": latest_enq.school_name if latest_enq else None,
                "address": latest_enq.address if latest_enq else None,
            }
        else:
            if latest_enq and latest_enq.status == "pending_approval":
                admission_status = "pending_approval"
            elif latest_enq and latest_enq.status == "rejected":
                admission_status = "rejected"
            else:
                admission_status = "needs_profile"
            if latest_enq:
                profile_details = {
                    "grade_name": latest_enq.target_grade,
                    "parent_name": latest_enq.parent_name,
                    "parent_phone": latest_enq.parent_phone,
                    "school_name": latest_enq.school_name,
                    "address": latest_enq.address,
                }
    elif role.code == "teacher":
        active_sp = db.scalar(select(StaffProfile).where(StaffProfile.user_id == user.id, StaffProfile.status == "active"))
        if active_sp:
            admission_status = "approved"
            profile_details = {
                "designation": active_sp.designation,
                "employee_code": active_sp.employee_code,
            }
        else:
            latest_tr = db.scalar(select(TeacherRequest).where(TeacherRequest.user_id == user.id))
            if latest_tr and latest_tr.status == "pending_approval":
                admission_status = "pending_approval"
            elif latest_tr and latest_tr.status == "rejected":
                admission_status = "rejected"
            else:
                admission_status = "needs_profile"

    return {
        "id": user.id,
        "full_name": user.full_name,
        "phone": user.phone,
        "email": user.email,
        "role_code": role.code,
        "role_name": role.name,
        "data_scope": role.data_scope,
        "permissions": perms,
        "status": user.status,
        "admission_status": admission_status,
        "preferred_language": user.preferred_language,
        "avatar_url": user.avatar_url,
        "profile_details": profile_details,
        "linked_children": linked_children,
        "last_login_at": _as_utc(user.last_login_at).isoformat().replace("+00:00", "Z") if user.last_login_at else None,
    }


def get_auth_context(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> AuthContext:
    if not credentials or credentials.scheme.lower() != "bearer":
        raise AppError(401, "AUTH_REQUIRED", "Authentication required.")
    try:
        payload = decode_access_token(credentials.credentials)
    except jwt.ExpiredSignatureError as exc:
        raise AppError(401, "TOKEN_EXPIRED", "Access token expired.") from exc
    except jwt.InvalidTokenError as exc:
        raise AppError(401, "TOKEN_INVALID", "Invalid access token.") from exc

    session = db.get(AuthSession, payload.get("sid"))
    if not session or session.revoked_at is not None or _as_utc(session.expires_at) <= datetime.now(UTC):
        raise AppError(401, "SESSION_EXPIRED", "Session expired or revoked.")

    user = db.get(User, payload.get("sub"))
    if not user or user.status != "active":
        raise AppError(401, "USER_INACTIVE", "Account unavailable.")

    data = serialize_user(db, user)
    return AuthContext(
        user=user,
        session=session,
        role_code=data["role_code"],
        role_name=data["role_name"],
        data_scope=data["data_scope"],
        permissions=data["permissions"],
        admission_status=data["admission_status"],
    )


def require_roles(*allowed: str):
    def _guard(ctx: AuthContext = Depends(get_auth_context)) -> AuthContext:
        if ctx.role_code not in allowed:
            raise AppError(403, "PERMISSION_DENIED", "You are not authorized to access this resource.")
        if ctx.role_code in ("teacher", "student") and ctx.admission_status != "approved":
            raise AppError(403, "APPROVAL_REQUIRED", "Your account is pending admin approval.")
        return ctx

    return _guard


def write_audit(
    db: Session,
    *,
    action: str,
    entity_type: str,
    entity_id: str | None = None,
    actor: User | None = None,
    actor_role: str | None = None,
    request: Request | None = None,
    after_json: dict | None = None,
) -> None:
    db.add(
        AuditLog(
            actor_user_id=actor.id if actor else None,
            actor_role=actor_role,
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
            request_id=getattr(request.state, "request_id", None) if request else None,
            ip_address=request.client.host if request and request.client else None,
            after_json=after_json,
        )
    )
