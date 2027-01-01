from __future__ import annotations

from datetime import UTC, date, datetime, time
from math import ceil
from typing import Literal
from urllib.parse import urlparse

from fastapi import APIRouter, BackgroundTasks, Depends, Query, Request
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete, func, or_, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import AuthContext, get_auth_context, get_linked_children, require_roles, write_audit
from app.core.exceptions import AppError
from app.core.responses import ok
from app.core.security import normalize_indian_phone, sign_student_qr
from app.models import (
    Announcement,
    Batch,
    BatchSubject,
    Enquiry,
    Exam,
    ExamResult,
    FeeInvoice,
    Guardian,
    InstituteProfile,
    LeaveRequest,
    Notification,
    Role,
    StaffProfile,
    Student,
    StudentAttendance,
    StudentGuardian,
    TeacherRequest,
    TimetableSlot,
    User,
    UserRole,
)

router = APIRouter(prefix="/api/v1", tags=["Phase 4 — Admin Management"])


# ---------------------------------------------------------------------------
# Request DTOs
# ---------------------------------------------------------------------------

class StudentCreatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    full_name: str = Field(min_length=2, max_length=150)
    grade_name: str = Field(min_length=1, max_length=60)
    batch_id: str | None = None
    phone: str | None = None
    guardian_name: str | None = Field(default=None, max_length=150)
    guardian_phone: str | None = None


class StudentUpdatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    full_name: str | None = Field(default=None, min_length=2, max_length=150)
    grade_name: str | None = Field(default=None, min_length=1, max_length=60)
    batch_id: str | None = None
    phone: str | None = None
    status: Literal["active", "inactive", "suspended", "graduated"] | None = None


class BatchUpdatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str | None = Field(default=None, min_length=2, max_length=120)
    grade_name: str | None = Field(default=None, min_length=1, max_length=60)
    batch_type: Literal["school_tuition", "competitive", "foundation", "crash_course"] | None = None
    primary_teacher_id: str | None = None
    status: Literal["active", "inactive"] | None = None


class TeacherUpdatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    full_name: str | None = Field(default=None, min_length=2, max_length=150)
    phone: str | None = Field(default=None, min_length=10, max_length=20)
    email: str | None = Field(default=None, max_length=255)
    designation: str | None = Field(default=None, min_length=2, max_length=80)
    status: Literal["active", "inactive"] | None = None
    batch_ids: list[str] | None = None


class TimetableSlotCreatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    batch_id: str
    subject_name: str = Field(min_length=1, max_length=80)
    teacher_staff_id: str | None = None
    room_name: str = Field(default="Room 1", min_length=1, max_length=40)
    day_of_week: int = Field(ge=1, le=7)
    start_time: str = Field(pattern=r"^\d{2}:\d{2}$")
    end_time: str = Field(pattern=r"^\d{2}:\d{2}$")


class StudentStatusPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: Literal["active", "inactive", "suspended", "graduated"]


class BatchCreatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=2, max_length=120)
    code: str = Field(min_length=2, max_length=32)
    grade_name: str = Field(min_length=1, max_length=60)
    batch_type: Literal["school_tuition", "competitive", "foundation", "crash_course"] = "school_tuition"
    primary_teacher_id: str | None = None


class TeacherCreatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    full_name: str = Field(min_length=2, max_length=150)
    phone: str = Field(min_length=10, max_length=20)
    email: str | None = Field(default=None, max_length=255)
    designation: str = Field(default="Faculty", min_length=2, max_length=80)


class EnquiryCreatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    student_name: str = Field(min_length=2, max_length=150)
    phone: str = Field(min_length=10, max_length=20)
    target_grade: str = Field(min_length=1, max_length=60)


class EnquiryConvertPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    batch_id: str | None = None


class AnnouncementCreatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str = Field(min_length=3, max_length=180)
    body: str = Field(min_length=5, max_length=2000)
    priority: Literal["normal", "important", "urgent"] = "normal"
    attachment_url: str | None = Field(default=None, max_length=500)


class LeaveReviewPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: Literal["approved", "rejected"]


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _next_admission_number(db: Session) -> str:
    year = date.today().year
    count = (db.scalar(select(func.count(Student.id))) or 0) + 1
    candidate = f"ACC-{year}-{count:04d}"
    while db.scalar(select(Student.id).where(Student.admission_number == candidate)):
        count += 1
        candidate = f"ACC-{year}-{count:04d}"
    return candidate


def _next_employee_code(db: Session) -> str:
    count = (db.scalar(select(func.count(StaffProfile.id))) or 0) + 1
    candidate = f"EMP-{count:03d}"
    while db.scalar(select(StaffProfile.id).where(StaffProfile.employee_code == candidate)):
        count += 1
        candidate = f"EMP-{count:03d}"
    return candidate


def _assert_student_access(db: Session, ctx: AuthContext, student: Student) -> None:
    if ctx.role_code in ("owner", "admin", "accountant", "receptionist"):
        return
    if ctx.role_code == "student":
        if student.user_id != ctx.user.id:
            raise AppError(403, "PERMISSION_DENIED", "You can only view your own student profile.")
        return
    if ctx.role_code == "parent":
        linked_ids = {c["id"] for c in get_linked_children(db, ctx.user.id)}
        if student.id not in linked_ids:
            raise AppError(403, "CHILD_ACCESS_DENIED", "You can only view linked children.")
        return
    if ctx.role_code == "teacher":
        staff = db.scalar(select(StaffProfile).where(StaffProfile.user_id == ctx.user.id))
        if not staff or not student.batch_id:
            raise AppError(403, "PERMISSION_DENIED", "Student is not in your assigned batches.")
        assigned = db.scalar(
            select(BatchSubject.id).where(
                BatchSubject.batch_id == student.batch_id,
                BatchSubject.teacher_staff_id == staff.id,
            )
        )
        if not assigned:
            raise AppError(403, "PERMISSION_DENIED", "Student is not in your assigned batches.")
        return
    raise AppError(403, "PERMISSION_DENIED", "Not authorized.")


# ---------------------------------------------------------------------------
# Students CRUD & Digital ID Card
# ---------------------------------------------------------------------------

@router.get("/students")
def list_students(
    request: Request,
    search: str | None = Query(default=None, max_length=100),
    batch_id: str | None = Query(default=None),
    status: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    ctx: AuthContext = Depends(require_roles("owner", "admin", "receptionist", "accountant", "teacher")),
    db: Session = Depends(get_db),
):
    stmt = select(Student, Batch).outerjoin(Batch, Batch.id == Student.batch_id)

    if ctx.role_code == "teacher":
        staff = db.scalar(select(StaffProfile).where(StaffProfile.user_id == ctx.user.id))
        if not staff:
            return ok([], request, pagination={"mode": "offset", "page": page, "page_size": page_size, "total": 0, "total_pages": 1})
        allowed_batch_ids = list(
            db.scalars(select(BatchSubject.batch_id).where(BatchSubject.teacher_staff_id == staff.id)).all()
        )
        if not allowed_batch_ids:
            return ok([], request, pagination={"mode": "offset", "page": page, "page_size": page_size, "total": 0, "total_pages": 1})
        stmt = stmt.where(Student.batch_id.in_(allowed_batch_ids))

    if search and search.strip():
        q = f"%{search.strip().lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(Student.full_name).like(q),
                func.lower(Student.admission_number).like(q),
                func.lower(Student.grade_name).like(q),
            )
        )
    if batch_id and batch_id != "all":
        stmt = stmt.where(Student.batch_id == batch_id)
    if status and status != "all":
        stmt = stmt.where(Student.status == status)

    count_stmt = select(func.count()).select_from(stmt.subquery())
    total = db.scalar(count_stmt) or 0

    rows = db.execute(
        stmt.order_by(Student.admission_date.desc(), Student.full_name.asc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    items = [
        {
            "id": st.id,
            "admission_number": st.admission_number,
            "full_name": st.full_name,
            "grade_name": st.grade_name,
            "batch_id": st.batch_id,
            "batch_name": b.name if b else "Unassigned",
            "admission_date": st.admission_date.isoformat(),
            "status": st.status,
        }
        for st, b in rows
    ]
    return ok(
        items,
        request,
        pagination={
            "mode": "offset",
            "page": page,
            "page_size": page_size,
            "total": int(total),
            "total_pages": max(1, ceil(total / page_size)),
        },
    )


@router.post("/students", status_code=201)
def create_student(
    payload: StudentCreatePayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "receptionist")),
    db: Session = Depends(get_db),
):
    if payload.batch_id:
        batch = db.get(Batch, payload.batch_id)
        if not batch:
            raise AppError(404, "BATCH_NOT_FOUND", "Selected batch does not exist.")

    linked_user_id = None
    if payload.phone and payload.phone.strip():
        norm_phone = normalize_indian_phone(payload.phone)
        if not norm_phone:
            raise AppError(422, "INVALID_PHONE", "Enter a valid 10-digit Indian student mobile number.")
        existing_user = db.scalar(select(User).where(User.phone == norm_phone))
        if not existing_user:
            student_role = db.scalar(select(Role).where(Role.code == "student"))
            existing_user = User(phone=norm_phone, full_name=payload.full_name.strip(), status="active")
            db.add(existing_user)
            db.flush()
            if student_role:
                db.add(UserRole(user_id=existing_user.id, role_id=student_role.id, is_active=True))
        linked_user_id = existing_user.id

    student = Student(
        user_id=linked_user_id,
        admission_number=_next_admission_number(db),
        full_name=payload.full_name.strip(),
        grade_name=payload.grade_name.strip(),
        batch_id=payload.batch_id,
        admission_date=date.today(),
        status="active",
    )
    db.add(student)
    db.flush()

    if payload.guardian_name and payload.guardian_phone:
        g_phone = normalize_indian_phone(payload.guardian_phone)
        if not g_phone:
            raise AppError(422, "INVALID_GUARDIAN_PHONE", "Enter a valid 10-digit guardian mobile number.")
        g_user = db.scalar(select(User).where(User.phone == g_phone))
        if not g_user:
            parent_role = db.scalar(select(Role).where(Role.code == "parent"))
            g_user = User(phone=g_phone, full_name=payload.guardian_name.strip(), status="active")
            db.add(g_user)
            db.flush()
            if parent_role:
                db.add(UserRole(user_id=g_user.id, role_id=parent_role.id, is_active=True))
        guardian = db.scalar(select(Guardian).where(Guardian.phone == g_phone))
        if not guardian:
            guardian = Guardian(user_id=g_user.id, full_name=payload.guardian_name.strip(), phone=g_phone)
            db.add(guardian)
            db.flush()
        db.add(StudentGuardian(student_id=student.id, guardian_id=guardian.id, relationship="parent", is_active=True))

    write_audit(
        db,
        action="student.created",
        entity_type="student",
        entity_id=student.id,
        actor=ctx.user,
        actor_role=ctx.role_code,
        request=request,
        after_json={"admission_number": student.admission_number, "full_name": student.full_name},
    )
    db.commit()

    batch = db.get(Batch, student.batch_id) if student.batch_id else None
    return ok(
        {
            "id": student.id,
            "admission_number": student.admission_number,
            "full_name": student.full_name,
            "grade_name": student.grade_name,
            "batch_id": student.batch_id,
            "batch_name": batch.name if batch else "Unassigned",
            "admission_date": student.admission_date.isoformat(),
            "status": student.status,
        },
        request,
    )


@router.get("/students/{student_id}")
def get_student_detail(
    student_id: str,
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    student = db.get(Student, student_id)
    if not student:
        raise AppError(404, "STUDENT_NOT_FOUND", "Student not found.")
    _assert_student_access(db, ctx, student)

    batch = db.get(Batch, student.batch_id) if student.batch_id else None
    g_rows = db.execute(
        select(Guardian, StudentGuardian.relationship)
        .join(StudentGuardian, StudentGuardian.guardian_id == Guardian.id)
        .where(StudentGuardian.student_id == student.id, StudentGuardian.is_active.is_(True))
    ).all()

    total_att = db.scalar(select(func.count(StudentAttendance.id)).where(StudentAttendance.student_id == student.id)) or 0
    present_att = (
        db.scalar(
            select(func.count(StudentAttendance.id)).where(
                StudentAttendance.student_id == student.id,
                StudentAttendance.status.in_(["present", "late", "excused"]),
            )
        )
        or 0
    )
    pending_fee = (
        db.scalar(
            select(func.coalesce(func.sum(FeeInvoice.balance_paise), 0)).where(
                FeeInvoice.student_id == student.id,
                FeeInvoice.status.in_(["issued", "partially_paid", "overdue"]),
            )
        )
        or 0
    )
    result_rows = db.execute(
        select(ExamResult, Exam)
        .join(Exam, Exam.id == ExamResult.exam_id)
        .where(ExamResult.student_id == student.id)
        .order_by(Exam.exam_date.desc())
        .limit(5)
    ).all()

    return ok(
        {
            "id": student.id,
            "admission_number": student.admission_number,
            "full_name": student.full_name,
            "grade_name": student.grade_name,
            "batch_id": student.batch_id,
            "batch_name": batch.name if batch else "Unassigned",
            "admission_date": student.admission_date.isoformat(),
            "status": student.status,
            "attendance_pct": round((present_att / total_att) * 100, 1) if total_att > 0 else 100.0,
            "total_attendance_days": int(total_att),
            "pending_fee_paise": int(pending_fee),
            "guardians": [
                {"id": g.id, "full_name": g.full_name, "phone": g.phone, "relationship": rel}
                for g, rel in g_rows
            ],
            "recent_results": [
                {
                    "exam_title": ex.title,
                    "subject_name": ex.subject_name,
                    "marks_obtained": float(r.marks_obtained) if r.marks_obtained is not None else None,
                    "max_marks": float(ex.max_marks),
                    "is_absent": r.is_absent,
                }
                for r, ex in result_rows
            ],
        },
        request,
    )


@router.patch("/students/{student_id}")
def update_student(
    student_id: str,
    payload: StudentUpdatePayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    student = db.get(Student, student_id)
    if not student:
        raise AppError(404, "STUDENT_NOT_FOUND", "Student not found.")

    if payload.batch_id is not None:
        if payload.batch_id == "":
            student.batch_id = None
        else:
            batch = db.get(Batch, payload.batch_id)
            if not batch:
                raise AppError(404, "BATCH_NOT_FOUND", "Selected batch does not exist.")
            student.batch_id = batch.id

    if payload.full_name is not None:
        student.full_name = payload.full_name.strip()
        if student.user_id:
            u = db.get(User, student.user_id)
            if u:
                u.full_name = student.full_name

    if payload.grade_name is not None:
        student.grade_name = payload.grade_name.strip()

    if payload.status is not None:
        student.status = payload.status

    if payload.phone is not None and payload.phone.strip() and student.user_id:
        norm_phone = normalize_indian_phone(payload.phone)
        if not norm_phone:
            raise AppError(422, "INVALID_PHONE", "Enter a valid 10-digit Indian mobile number.")
        conflict = db.scalar(select(User.id).where(User.phone == norm_phone, User.id != student.user_id))
        if conflict:
            raise AppError(409, "PHONE_EXISTS", "Another account already uses this mobile number.")
        u = db.get(User, student.user_id)
        if u:
            u.phone = norm_phone

    write_audit(
        db,
        action="student.updated",
        entity_type="student",
        entity_id=student.id,
        actor=ctx.user,
        actor_role=ctx.role_code,
        request=request,
        after_json={"full_name": student.full_name, "grade_name": student.grade_name, "batch_id": student.batch_id, "status": student.status},
    )
    db.commit()
    return ok({"id": student.id, "full_name": student.full_name, "grade_name": student.grade_name, "batch_id": student.batch_id, "status": student.status}, request)


@router.delete("/students/{student_id}")
def delete_student(
    student_id: str,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    student = db.get(Student, student_id)
    if not student:
        raise AppError(404, "STUDENT_NOT_FOUND", "Student not found.")
    name = student.full_name
    adm = student.admission_number
    db.delete(student)
    write_audit(
        db,
        action="student.deleted",
        entity_type="student",
        entity_id=student_id,
        actor=ctx.user,
        actor_role=ctx.role_code,
        request=request,
        after_json={"admission_number": adm, "full_name": name},
    )
    db.commit()
    return ok({"deleted": True, "id": student_id}, request)


@router.patch("/students/{student_id}/status")
def update_student_status(
    student_id: str,
    payload: StudentStatusPayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    student = db.get(Student, student_id)
    if not student:
        raise AppError(404, "STUDENT_NOT_FOUND", "Student not found.")
    old_status = student.status
    student.status = payload.status
    write_audit(
        db,
        action="student.status_updated",
        entity_type="student",
        entity_id=student.id,
        actor=ctx.user,
        actor_role=ctx.role_code,
        request=request,
        after_json={"from": old_status, "to": payload.status},
    )
    db.commit()
    return ok({"id": student.id, "status": student.status}, request)


@router.get("/students/{student_id}/id-card")
def get_student_id_card(
    student_id: str,
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    student = db.get(Student, student_id)
    if not student:
        raise AppError(404, "STUDENT_NOT_FOUND", "Student not found.")
    _assert_student_access(db, ctx, student)
    batch = db.get(Batch, student.batch_id) if student.batch_id else None
    inst = db.get(InstituteProfile, 1)
    return ok(
        {
            "institute_name": inst.name if inst else "Ashwin Coaching Center",
            "institute_phone": inst.support_phone if inst else "+919820000000",
            "student_name": student.full_name,
            "admission_number": student.admission_number,
            "grade_name": student.grade_name,
            "batch_name": batch.name if batch else "Unassigned",
            "admission_date": student.admission_date.isoformat(),
            "status": student.status,
            "qr_payload": sign_student_qr(student.id, student.admission_number),
        },
        request,
    )


# ---------------------------------------------------------------------------
# Batches & Teachers
# ---------------------------------------------------------------------------

@router.get("/batches")
def list_batches(
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        select(Batch, StaffProfile, User)
        .outerjoin(StaffProfile, StaffProfile.id == Batch.primary_teacher_id)
        .outerjoin(User, User.id == StaffProfile.user_id)
        .order_by(Batch.name.asc())
    ).all()
    counts = dict(
        db.execute(
            select(Student.batch_id, func.count(Student.id))
            .where(Student.status == "active", Student.batch_id.is_not(None))
            .group_by(Student.batch_id)
        ).all()
    )
    items = [
        {
            "id": b.id,
            "code": b.code,
            "name": b.name,
            "grade_name": b.grade_name,
            "batch_type": b.batch_type,
            "primary_teacher_name": u.full_name if u else "Unassigned",
            "student_count": int(counts.get(b.id, 0)),
            "status": b.status,
        }
        for b, _sp, u in rows
    ]
    return ok(items, request)


@router.post("/batches", status_code=201)
def create_batch(
    payload: BatchCreatePayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    if db.scalar(select(Batch.id).where(Batch.code == payload.code.strip().upper())):
        raise AppError(409, "BATCH_CODE_EXISTS", "A batch with this code already exists.")
    b = Batch(
        code=payload.code.strip().upper(),
        name=payload.name.strip(),
        grade_name=payload.grade_name.strip(),
        batch_type=payload.batch_type,
        primary_teacher_id=payload.primary_teacher_id,
        status="active",
    )
    db.add(b)
    db.flush()
    write_audit(db, action="batch.created", entity_type="batch", entity_id=b.id, actor=ctx.user, actor_role=ctx.role_code, request=request, after_json={"code": b.code, "name": b.name})
    db.commit()
    return ok({"id": b.id, "code": b.code, "name": b.name, "grade_name": b.grade_name, "batch_type": b.batch_type, "student_count": 0, "status": b.status}, request)


@router.get("/teachers")
def list_teachers(
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "receptionist")),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        select(StaffProfile, User)
        .join(User, User.id == StaffProfile.user_id)
        .where(StaffProfile.is_teacher.is_(True))
        .order_by(User.full_name.asc())
    ).all()
    bs_rows = db.execute(
        select(BatchSubject.teacher_staff_id, BatchSubject.batch_id)
        .where(BatchSubject.teacher_staff_id.is_not(None))
    ).all()
    batches_by_teacher: dict[str, set[str]] = {}
    for tid, bid in bs_rows:
        if tid:
            batches_by_teacher.setdefault(tid, set()).add(bid)

    items = [
        {
            "id": sp.id,
            "user_id": u.id,
            "employee_code": sp.employee_code,
            "full_name": u.full_name,
            "phone": u.phone,
            "email": u.email,
            "designation": sp.designation,
            "assigned_batches_count": len(batches_by_teacher.get(sp.id, set())),
            "assigned_batch_ids": sorted(batches_by_teacher.get(sp.id, set())),
            "status": sp.status,
        }
        for sp, u in rows
    ]
    return ok(items, request)


@router.patch("/batches/{batch_id}")
def update_batch(
    batch_id: str,
    payload: BatchUpdatePayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    b = db.get(Batch, batch_id)
    if not b:
        raise AppError(404, "BATCH_NOT_FOUND", "Batch not found.")
    if payload.name is not None:
        b.name = payload.name.strip()
    if payload.grade_name is not None:
        b.grade_name = payload.grade_name.strip()
    if payload.batch_type is not None:
        b.batch_type = payload.batch_type
    if payload.primary_teacher_id is not None:
        b.primary_teacher_id = payload.primary_teacher_id or None
    if payload.status is not None:
        b.status = payload.status
    write_audit(db, action="batch.updated", entity_type="batch", entity_id=b.id, actor=ctx.user, actor_role=ctx.role_code, request=request, after_json={"name": b.name, "status": b.status})
    db.commit()
    return ok({"id": b.id, "name": b.name, "grade_name": b.grade_name, "status": b.status}, request)


@router.delete("/batches/{batch_id}")
def delete_batch(
    batch_id: str,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    b = db.get(Batch, batch_id)
    if not b:
        raise AppError(404, "BATCH_NOT_FOUND", "Batch not found.")
    db.delete(b)
    write_audit(db, action="batch.deleted", entity_type="batch", entity_id=batch_id, actor=ctx.user, actor_role=ctx.role_code, request=request, after_json={"name": b.name})
    db.commit()
    return ok({"deleted": True, "id": batch_id}, request)


@router.patch("/teachers/{teacher_id}")
def update_teacher(
    teacher_id: str,
    payload: TeacherUpdatePayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    sp = db.get(StaffProfile, teacher_id)
    if not sp:
        raise AppError(404, "TEACHER_NOT_FOUND", "Teacher not found.")
    u = db.get(User, sp.user_id)
    if not u:
        raise AppError(404, "USER_NOT_FOUND", "Teacher user account not found.")

    if payload.full_name is not None:
        u.full_name = payload.full_name.strip()
    if payload.designation is not None:
        sp.designation = payload.designation.strip()
    if payload.email is not None:
        u.email = payload.email.strip().lower() or None
    if payload.phone is not None and payload.phone.strip():
        norm_phone = normalize_indian_phone(payload.phone)
        if not norm_phone:
            raise AppError(422, "INVALID_PHONE", "Enter a valid 10-digit Indian mobile number.")
        conflict = db.scalar(select(User.id).where(User.phone == norm_phone, User.id != u.id))
        if conflict:
            raise AppError(409, "PHONE_EXISTS", "Another account already uses this mobile number.")
        u.phone = norm_phone
    if payload.status is not None:
        sp.status = payload.status
        u.status = "active" if payload.status == "active" else "suspended"

    if payload.batch_ids is not None:
        db.execute(delete(BatchSubject).where(BatchSubject.teacher_staff_id == sp.id))
        for bid in payload.batch_ids:
            if db.get(Batch, bid):
                db.add(BatchSubject(batch_id=bid, subject_name=sp.designation or "General", teacher_staff_id=sp.id))

    write_audit(db, action="teacher.updated", entity_type="staff_profile", entity_id=sp.id, actor=ctx.user, actor_role=ctx.role_code, request=request, after_json={"full_name": u.full_name, "designation": sp.designation, "status": sp.status})
    db.commit()
    return ok({"id": sp.id, "full_name": u.full_name, "designation": sp.designation, "status": sp.status}, request)


@router.delete("/teachers/{teacher_id}")
def delete_teacher(
    teacher_id: str,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    sp = db.get(StaffProfile, teacher_id)
    if not sp:
        raise AppError(404, "TEACHER_NOT_FOUND", "Teacher not found.")
    u = db.get(User, sp.user_id)
    name = u.full_name if u else sp.employee_code
    db.execute(delete(BatchSubject).where(BatchSubject.teacher_staff_id == sp.id))
    db.delete(sp)
    if u:
        u.status = "deactivated"
    write_audit(db, action="teacher.deleted", entity_type="staff_profile", entity_id=teacher_id, actor=ctx.user, actor_role=ctx.role_code, request=request, after_json={"full_name": name})
    db.commit()
    return ok({"deleted": True, "id": teacher_id}, request)


@router.post("/teachers", status_code=201)
def create_teacher(
    payload: TeacherCreatePayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    norm_phone = normalize_indian_phone(payload.phone)
    if not norm_phone:
        raise AppError(422, "INVALID_PHONE", "Enter a valid 10-digit Indian mobile number.")
    if db.scalar(select(User.id).where(User.phone == norm_phone)):
        raise AppError(409, "PHONE_EXISTS", "An account with this mobile number already exists.")

    teacher_role = db.scalar(select(Role).where(Role.code == "teacher"))
    u = User(phone=norm_phone, email=payload.email, full_name=payload.full_name.strip(), status="active")
    db.add(u)
    db.flush()
    if teacher_role:
        db.add(UserRole(user_id=u.id, role_id=teacher_role.id, is_active=True))

    sp = StaffProfile(
        user_id=u.id,
        employee_code=_next_employee_code(db),
        designation=payload.designation.strip(),
        is_teacher=True,
        status="active",
    )
    db.add(sp)
    db.flush()
    write_audit(db, action="teacher.created", entity_type="staff_profile", entity_id=sp.id, actor=ctx.user, actor_role=ctx.role_code, request=request, after_json={"employee_code": sp.employee_code, "full_name": u.full_name})
    db.commit()
    return ok(
        {
            "id": sp.id,
            "user_id": u.id,
            "employee_code": sp.employee_code,
            "full_name": u.full_name,
            "phone": u.phone,
            "email": u.email,
            "designation": sp.designation,
            "assigned_batches_count": 0,
            "status": sp.status,
        },
        request,
    )


# ---------------------------------------------------------------------------
# Enquiries & Atomic Conversion
# ---------------------------------------------------------------------------

@router.get("/enquiries")
def list_enquiries(
    request: Request,
    status: str | None = Query(default=None),
    ctx: AuthContext = Depends(require_roles("owner", "admin", "receptionist")),
    db: Session = Depends(get_db),
):
    stmt = select(Enquiry)
    if status and status != "all":
        stmt = stmt.where(Enquiry.status == status)
    rows = db.scalars(stmt.order_by(Enquiry.created_at.desc())).all()
    items = [
        {
            "id": e.id,
            "user_id": e.user_id,
            "student_name": e.student_name,
            "phone": e.phone,
            "email": e.email,
            "target_grade": e.target_grade,
            "preferred_batch_id": e.preferred_batch_id,
            "parent_name": e.parent_name,
            "parent_phone": e.parent_phone,
            "school_name": e.school_name,
            "status": e.status,
            "rejection_reason": e.rejection_reason,
            "created_at": e.created_at.isoformat().replace("+00:00", "Z"),
        }
        for e in rows
    ]
    return ok(items, request)


@router.post("/enquiries", status_code=201)
def create_enquiry(
    payload: EnquiryCreatePayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "receptionist")),
    db: Session = Depends(get_db),
):
    norm_phone = normalize_indian_phone(payload.phone)
    if not norm_phone:
        raise AppError(422, "INVALID_PHONE", "Enter a valid 10-digit Indian mobile number.")
    e = Enquiry(student_name=payload.student_name.strip(), phone=norm_phone, target_grade=payload.target_grade.strip(), status="new")
    db.add(e)
    db.flush()
    write_audit(db, action="enquiry.created", entity_type="enquiry", entity_id=e.id, actor=ctx.user, actor_role=ctx.role_code, request=request)
    db.commit()
    return ok({"id": e.id, "student_name": e.student_name, "phone": e.phone, "target_grade": e.target_grade, "status": e.status, "created_at": e.created_at.isoformat().replace("+00:00", "Z")}, request)


@router.post("/enquiries/{enquiry_id}/convert")
def convert_enquiry(
    enquiry_id: str,
    payload: EnquiryConvertPayload,
    request: Request,
    background_tasks: BackgroundTasks,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "receptionist")),
    db: Session = Depends(get_db),
):
    from app.services.notifications import dispatch_notifications

    e = db.get(Enquiry, enquiry_id)
    if not e:
        raise AppError(404, "ENQUIRY_NOT_FOUND", "Enquiry not found.")
    if e.status == "converted":
        raise AppError(409, "ALREADY_CONVERTED", "This enquiry is already converted.")

    existing_student = db.scalar(select(Student).where(Student.user_id == e.user_id)) if e.user_id else None
    if existing_student:
        e.status = "converted"
        db.commit()
        return ok({"enquiry_id": e.id, "student_id": existing_student.id, "admission_number": existing_student.admission_number}, request)

    chosen_batch_id = payload.batch_id or e.preferred_batch_id
    if not chosen_batch_id:
        match_batch = db.scalar(select(Batch).where(Batch.status == "active", Batch.grade_name == e.target_grade))
        if not match_batch:
            match_batch = db.scalar(select(Batch).where(Batch.status == "active"))
        chosen_batch_id = match_batch.id if match_batch else None

    student = Student(
        user_id=e.user_id,
        admission_number=_next_admission_number(db),
        full_name=e.student_name,
        grade_name=e.target_grade,
        batch_id=chosen_batch_id,
        admission_date=date.today(),
        status="active",
    )
    db.add(student)
    e.status = "converted"
    db.flush()

    if e.user_id:
        dispatch_notifications(
            db,
            title="Admission Approved! 🎉",
            body=f"Welcome {e.student_name}! Your admission ({student.admission_number}) is confirmed. Your Student App is now unlocked.",
            category="announcement",
            severity="success",
            recipients=[(e.user_id, "student", student.id)],
            sender_id=ctx.user.id,
            sender_name=ctx.user.full_name,
            sender_role=ctx.role_code,
            batch_id=chosen_batch_id,
            entity_type="admission_approved",
            entity_id=student.id,
            background_tasks=background_tasks,
        )

    write_audit(db, action="enquiry.converted", entity_type="enquiry", entity_id=e.id, actor=ctx.user, actor_role=ctx.role_code, request=request, after_json={"student_id": student.id, "admission_number": student.admission_number})
    db.commit()
    return ok({"enquiry_id": e.id, "student_id": student.id, "admission_number": student.admission_number}, request)


@router.post("/enquiries/{enquiry_id}/reject")
def reject_enquiry(
    enquiry_id: str,
    request: Request,
    background_tasks: BackgroundTasks,
    reason: str = Query(default="Please contact coaching office for details."),
    ctx: AuthContext = Depends(require_roles("owner", "admin", "receptionist")),
    db: Session = Depends(get_db),
):
    from app.services.notifications import dispatch_notifications

    e = db.get(Enquiry, enquiry_id)
    if not e:
        raise AppError(404, "ENQUIRY_NOT_FOUND", "Enquiry not found.")
    e.status = "rejected"
    e.rejection_reason = reason.strip()
    if e.user_id:
        dispatch_notifications(
            db,
            title="Admission Request Update",
            body=e.rejection_reason,
            category="announcement",
            severity="warning",
            recipients=[(e.user_id, "student", None)],
            sender_id=ctx.user.id,
            sender_name=ctx.user.full_name,
            sender_role=ctx.role_code,
            entity_type="admission_rejected",
            entity_id=e.id,
            background_tasks=background_tasks,
        )
    db.commit()
    return ok({"enquiry_id": e.id, "status": e.status}, request)


@router.get("/teacher-requests")
def list_teacher_requests(
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(select(TeacherRequest).order_by(TeacherRequest.created_at.desc())).all()
    return ok(
        [
            {
                "id": tr.id,
                "user_id": tr.user_id,
                "full_name": tr.full_name,
                "phone": tr.phone,
                "email": tr.email,
                "designation": tr.designation,
                "subjects": tr.subjects,
                "qualification": tr.qualification,
                "experience_years": tr.experience_years,
                "status": tr.status,
                "rejection_reason": tr.rejection_reason,
                "created_at": tr.created_at.isoformat().replace("+00:00", "Z"),
            }
            for tr in rows
        ],
        request,
    )


@router.post("/teacher-requests/{request_id}/approve")
def approve_teacher_request(
    request_id: str,
    request: Request,
    background_tasks: BackgroundTasks,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    from app.services.notifications import dispatch_notifications

    tr = db.get(TeacherRequest, request_id)
    if not tr:
        raise AppError(404, "TEACHER_REQUEST_NOT_FOUND", "Teacher request not found.")
    if tr.status == "approved":
        raise AppError(409, "ALREADY_APPROVED", "This teacher request is already approved.")

    sp = db.scalar(select(StaffProfile).where(StaffProfile.user_id == tr.user_id))
    if not sp:
        cnt = db.scalar(select(func.count(StaffProfile.id))) or 0
        sp = StaffProfile(
            user_id=tr.user_id,
            employee_code=f"EMP-{cnt + 1:04d}",
            designation=tr.designation or "Faculty",
            is_teacher=True,
            status="active",
        )
        db.add(sp)
    else:
        sp.status = "active"
        sp.designation = tr.designation or sp.designation
    tr.status = "approved"
    db.flush()

    dispatch_notifications(
        db,
        title="Teacher Access Approved! 🎉",
        body=f"Welcome {tr.full_name}! Admin approved your teacher profile ({sp.employee_code}). Your Teacher Portal is now unlocked.",
        category="announcement",
        severity="success",
        recipients=[(tr.user_id, "teacher", None)],
        sender_id=ctx.user.id,
        sender_name=ctx.user.full_name,
        sender_role=ctx.role_code,
        entity_type="teacher_approved",
        entity_id=sp.id,
        background_tasks=background_tasks,
    )
    write_audit(db, action="teacher_request.approved", entity_type="teacher_request", entity_id=tr.id, actor=ctx.user, actor_role=ctx.role_code, request=request)
    db.commit()
    return ok({"request_id": tr.id, "staff_id": sp.id, "employee_code": sp.employee_code}, request)


@router.post("/teacher-requests/{request_id}/reject")
def reject_teacher_request(
    request_id: str,
    request: Request,
    background_tasks: BackgroundTasks,
    reason: str = Query(default="Please contact Ashwin Coaching Admin office."),
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    from app.services.notifications import dispatch_notifications

    tr = db.get(TeacherRequest, request_id)
    if not tr:
        raise AppError(404, "TEACHER_REQUEST_NOT_FOUND", "Teacher request not found.")
    tr.status = "rejected"
    tr.rejection_reason = reason.strip()
    dispatch_notifications(
        db,
        title="Teacher Request Update",
        body=tr.rejection_reason,
        category="announcement",
        severity="warning",
        recipients=[(tr.user_id, "teacher", None)],
        sender_id=ctx.user.id,
        sender_name=ctx.user.full_name,
        sender_role=ctx.role_code,
        entity_type="teacher_rejected",
        entity_id=tr.id,
        background_tasks=background_tasks,
    )
    db.commit()
    return ok({"request_id": tr.id, "status": tr.status}, request)


# ---------------------------------------------------------------------------
# Announcements & Leave Approvals
# ---------------------------------------------------------------------------

@router.get("/announcements")
def list_announcements(
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    rows = db.scalars(select(Announcement).order_by(Announcement.published_at.desc()).limit(30)).all()
    items = [
        {
            "id": a.id,
            "title": a.title,
            "body": a.body,
            "priority": a.priority,
            "published_at": a.published_at.isoformat().replace("+00:00", "Z"),
        }
        for a in rows
    ]
    return ok(items, request)


@router.post("/announcements", status_code=201)
def create_announcement(
    payload: AnnouncementCreatePayload,
    request: Request,
    background_tasks: BackgroundTasks,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    from app.services.notifications import dispatch_notifications, resolve_audience_users

    clean_att_url: str | None = None
    if payload.attachment_url and payload.attachment_url.strip():
        clean_att_url = payload.attachment_url.strip()
        parsed_att = urlparse(clean_att_url)
        if parsed_att.scheme.lower() not in ("http", "https") or not parsed_att.netloc:
            raise AppError(422, "INVALID_URL", "Attachment URL must be a valid http or https link.")

    ann = Announcement(title=payload.title.strip(), body=payload.body.strip(), priority=payload.priority, published_at=datetime.now(UTC))
    db.add(ann)
    db.flush()

    recipients = resolve_audience_users(db, "all_users")
    created = dispatch_notifications(
        db,
        title=ann.title,
        body=ann.body,
        category="announcement",
        severity="urgent" if ann.priority == "urgent" else "info",
        recipients=recipients,
        sender_id=ctx.user.id,
        sender_name=ctx.user.full_name,
        sender_role=ctx.role_code,
        entity_type="announcement",
        entity_id=ann.id,
        attachment_url=clean_att_url,
        background_tasks=background_tasks,
    )
    write_audit(db, action="announcement.published", entity_type="announcement", entity_id=ann.id, actor=ctx.user, actor_role=ctx.role_code, request=request)
    db.commit()
    return ok({"id": ann.id, "title": ann.title, "body": ann.body, "priority": ann.priority, "published_at": ann.published_at.isoformat().replace("+00:00", "Z"), "notified_users": len(created)}, request)


@router.get("/leaves")
def list_leaves(
    request: Request,
    status: str | None = Query(default=None),
    ctx: AuthContext = Depends(require_roles("owner", "admin", "teacher")),
    db: Session = Depends(get_db),
):
    stmt = (
        select(LeaveRequest, User, Student)
        .join(User, User.id == LeaveRequest.applicant_user_id)
        .outerjoin(Student, Student.id == LeaveRequest.student_id)
    )
    if ctx.role_code == "teacher":
        staff = db.scalar(select(StaffProfile).where(StaffProfile.user_id == ctx.user.id))
        b1 = list(db.scalars(select(Batch.id).where(Batch.primary_teacher_id == staff.id)).all()) if staff else []
        b2 = list(db.scalars(select(BatchSubject.batch_id).where(BatchSubject.teacher_staff_id == staff.id)).all()) if staff else []
        teacher_bids = list(set(b1 + b2))
        if teacher_bids:
            stmt = stmt.where(
                or_(
                    LeaveRequest.applicant_user_id == ctx.user.id,
                    Student.batch_id.in_(teacher_bids),
                )
            )
        else:
            stmt = stmt.where(LeaveRequest.applicant_user_id == ctx.user.id)
    if status and status != "all":
        stmt = stmt.where(LeaveRequest.status == status)
    rows = db.execute(stmt.order_by(LeaveRequest.created_at.desc()).limit(50)).all()
    items = [
        {
            "id": lr.id,
            "applicant_name": u.full_name,
            "student_name": st.full_name if st else None,
            "from_date": lr.from_date.isoformat(),
            "to_date": lr.to_date.isoformat(),
            "reason": lr.reason,
            "status": lr.status,
            "created_at": lr.created_at.isoformat().replace("+00:00", "Z"),
        }
        for lr, u, st in rows
    ]
    return ok(items, request)


@router.patch("/leaves/{leave_id}/review")
def review_leave(
    leave_id: str,
    payload: LeaveReviewPayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    lr = db.get(LeaveRequest, leave_id)
    if not lr:
        raise AppError(404, "LEAVE_NOT_FOUND", "Leave request not found.")
    lr.status = payload.status
    db.add(
        Notification(
            user_id=lr.applicant_user_id,
            title=f"Leave request {payload.status}",
            body=f"Your leave request ({lr.from_date.isoformat()} to {lr.to_date.isoformat()}) was {payload.status}.",
            category="leave_status",
            severity="success" if payload.status == "approved" else "warning",
            entity_type="leave_request",
            entity_id=lr.id,
            student_id=lr.student_id,
        )
    )
    write_audit(db, action="leave.reviewed", entity_type="leave_request", entity_id=lr.id, actor=ctx.user, actor_role=ctx.role_code, request=request, after_json={"status": payload.status})
    db.commit()
    return ok({"id": lr.id, "status": lr.status}, request)


# ---------------------------------------------------------------------------
# Timetable Management (Admin)
# ---------------------------------------------------------------------------

@router.get("/timetable")
def list_timetable_slots(
    request: Request,
    batch_id: str | None = Query(default=None),
    ctx: AuthContext = Depends(require_roles("owner", "admin", "teacher")),
    db: Session = Depends(get_db),
):
    stmt = (
        select(TimetableSlot, Batch, StaffProfile, User)
        .join(Batch, Batch.id == TimetableSlot.batch_id)
        .outerjoin(StaffProfile, StaffProfile.id == TimetableSlot.teacher_staff_id)
        .outerjoin(User, User.id == StaffProfile.user_id)
    )
    if batch_id:
        stmt = stmt.where(TimetableSlot.batch_id == batch_id)
    rows = db.execute(stmt.order_by(TimetableSlot.day_of_week.asc(), TimetableSlot.start_time.asc())).all()
    items = [
        {
            "id": slot.id,
            "batch_id": slot.batch_id,
            "batch_name": b.name,
            "subject_name": slot.subject_name,
            "teacher_staff_id": slot.teacher_staff_id,
            "teacher_name": u.full_name if u else "TBA",
            "room_name": slot.room_name,
            "day_of_week": slot.day_of_week,
            "start_time": slot.start_time.strftime("%H:%M"),
            "end_time": slot.end_time.strftime("%H:%M"),
        }
        for slot, b, _sp, u in rows
    ]
    return ok(items, request)


@router.post("/timetable", status_code=201)
def create_timetable_slot(
    payload: TimetableSlotCreatePayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    batch = db.get(Batch, payload.batch_id)
    if not batch:
        raise AppError(404, "BATCH_NOT_FOUND", "Batch not found.")
    sh, sm = map(int, payload.start_time.split(":"))
    eh, em = map(int, payload.end_time.split(":"))
    slot = TimetableSlot(
        batch_id=batch.id,
        subject_name=payload.subject_name.strip(),
        teacher_staff_id=payload.teacher_staff_id or None,
        room_name=payload.room_name.strip(),
        day_of_week=payload.day_of_week,
        start_time=time(sh, sm),
        end_time=time(eh, em),
    )
    db.add(slot)
    db.flush()
    write_audit(db, action="timetable.created", entity_type="timetable_slot", entity_id=slot.id, actor=ctx.user, actor_role=ctx.role_code, request=request, after_json={"batch": batch.name, "subject": slot.subject_name})
    db.commit()
    return ok({"id": slot.id, "batch_id": slot.batch_id, "subject_name": slot.subject_name}, request)


@router.delete("/timetable/{slot_id}")
def delete_timetable_slot(
    slot_id: str,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    slot = db.get(TimetableSlot, slot_id)
    if not slot:
        raise AppError(404, "SLOT_NOT_FOUND", "Timetable slot not found.")
    db.delete(slot)
    write_audit(db, action="timetable.deleted", entity_type="timetable_slot", entity_id=slot_id, actor=ctx.user, actor_role=ctx.role_code, request=request)
    db.commit()
    return ok({"deleted": True, "id": slot_id}, request)
