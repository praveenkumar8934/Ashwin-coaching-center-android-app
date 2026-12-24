from __future__ import annotations

from datetime import UTC, date, datetime
from math import ceil
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, Depends, Query, Request
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import AuthContext, get_auth_context, get_linked_children, require_roles, write_audit
from app.core.exceptions import AppError
from app.core.responses import ok
from app.core.security import normalize_indian_phone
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
    status: Literal["active", "inactive", "suspended", "graduated"] | None = None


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
            "qr_payload": f"ACC:{student.admission_number}:{student.id}",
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
    batch_counts = dict(
        db.execute(
            select(BatchSubject.teacher_staff_id, func.count(func.distinct(BatchSubject.batch_id)))
            .where(BatchSubject.teacher_staff_id.is_not(None))
            .group_by(BatchSubject.teacher_staff_id)
        ).all()
    )
    items = [
        {
            "id": sp.id,
            "user_id": u.id,
            "employee_code": sp.employee_code,
            "full_name": u.full_name,
            "phone": u.phone,
            "email": u.email,
            "designation": sp.designation,
            "assigned_batches_count": int(batch_counts.get(sp.id, 0)),
            "status": sp.status,
        }
        for sp, u in rows
    ]
    return ok(items, request)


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
            "student_name": e.student_name,
            "phone": e.phone,
            "target_grade": e.target_grade,
            "status": e.status,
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
    ctx: AuthContext = Depends(require_roles("owner", "admin", "receptionist")),
    db: Session = Depends(get_db),
):
    e = db.get(Enquiry, enquiry_id)
    if not e:
        raise AppError(404, "ENQUIRY_NOT_FOUND", "Enquiry not found.")
    if e.status == "converted":
        raise AppError(409, "ALREADY_CONVERTED", "This enquiry is already converted.")

    student = Student(
        admission_number=_next_admission_number(db),
        full_name=e.student_name,
        grade_name=e.target_grade,
        batch_id=payload.batch_id,
        admission_date=date.today(),
        status="active",
    )
    db.add(student)
    e.status = "converted"
    db.flush()
    write_audit(db, action="enquiry.converted", entity_type="enquiry", entity_id=e.id, actor=ctx.user, actor_role=ctx.role_code, request=request, after_json={"student_id": student.id, "admission_number": student.admission_number})
    db.commit()
    return ok({"enquiry_id": e.id, "student_id": student.id, "admission_number": student.admission_number}, request)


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
