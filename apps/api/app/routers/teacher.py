from __future__ import annotations

from datetime import UTC, date, datetime
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, Depends, Header, Query, Request
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import AuthContext, get_auth_context, get_linked_children, require_roles, write_audit
from app.core.exceptions import AppError
from app.core.responses import ok
from app.core.security import verify_student_qr_signature
from app.services.notifications import dispatch_notifications
from app.models import (
    Batch,
    BatchSubject,
    IdempotencyKey,
    LeaveRequest,
    Notification,
    StaffProfile,
    Student,
    StudentAttendance,
    StudentGuardian,
    Guardian,
    User,
)

router = APIRouter(prefix="/api/v1", tags=["Phase 5 — Teacher & Attendance"])


class AttendanceRecordInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    student_id: str
    status: Literal["present", "absent", "late", "excused"]


class BatchAttendanceMarkPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    attendance_date: date
    base_version: int = Field(ge=0, default=0)
    client_mutation_id: str = Field(min_length=6, max_length=120)
    records: list[AttendanceRecordInput] = Field(min_length=1, max_length=300)


class LeaveCreatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    from_date: date
    to_date: date
    reason: str = Field(min_length=3, max_length=500)
    student_id: str | None = None


def _assert_batch_teacher_or_admin(db: Session, ctx: AuthContext, batch_id: str) -> Batch:
    batch = db.get(Batch, batch_id)
    if not batch:
        raise AppError(404, "BATCH_NOT_FOUND", "Batch not found.")

    if ctx.role_code in ("owner", "admin"):
        return batch

    if ctx.role_code == "teacher":
        staff = db.scalar(select(StaffProfile).where(StaffProfile.user_id == ctx.user.id))
        if not staff:
            raise AppError(403, "PERMISSION_DENIED", "Teacher profile not configured.")
        if batch.primary_teacher_id == staff.id:
            return batch
        assigned = db.scalar(
            select(BatchSubject.id).where(
                BatchSubject.batch_id == batch.id,
                BatchSubject.teacher_staff_id == staff.id,
            )
        )
        if assigned:
            return batch
        raise AppError(403, "BATCH_ACCESS_DENIED", "You are not assigned to this batch.")

    raise AppError(403, "PERMISSION_DENIED", "You do not have permission to manage batch attendance.")


@router.get("/attendance/batches/{batch_id}/roster")
def get_batch_roster(
    batch_id: str,
    request: Request,
    attendance_date: date = Query(default_factory=date.today),
    ctx: AuthContext = Depends(require_roles("owner", "admin", "teacher")),
    db: Session = Depends(get_db),
):
    batch = _assert_batch_teacher_or_admin(db, ctx, batch_id)

    students = db.scalars(
        select(Student)
        .where(Student.batch_id == batch.id, Student.status == "active")
        .order_by(Student.full_name.asc())
    ).all()

    att_rows = db.scalars(
        select(StudentAttendance).where(
            StudentAttendance.batch_id == batch.id,
            StudentAttendance.attendance_date == attendance_date,
        )
    ).all()
    att_map = {a.student_id: a for a in att_rows}
    current_version = max((a.version for a in att_rows), default=0)

    return ok(
        {
            "batch": {
                "id": batch.id,
                "code": batch.code,
                "name": batch.name,
                "grade_name": batch.grade_name,
            },
            "attendance_date": attendance_date.isoformat(),
            "current_version": current_version,
            "students": [
                {
                    "student_id": s.id,
                    "admission_number": s.admission_number,
                    "full_name": s.full_name,
                    "status": att_map[s.id].status if s.id in att_map else None,
                    "version": att_map[s.id].version if s.id in att_map else 0,
                }
                for s in students
            ],
        },
        request,
    )


@router.post("/attendance/batches/{batch_id}/mark")
def mark_batch_attendance(
    batch_id: str,
    payload: BatchAttendanceMarkPayload,
    request: Request,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    ctx: AuthContext = Depends(require_roles("owner", "admin", "teacher")),
    db: Session = Depends(get_db),
):
    batch = _assert_batch_teacher_or_admin(db, ctx, batch_id)
    idem_key = idempotency_key or payload.client_mutation_id

    existing_idem = db.scalar(select(IdempotencyKey).where(IdempotencyKey.key == idem_key))
    if existing_idem:
        return ok(existing_idem.response_json, request)

    existing_rows = db.scalars(
        select(StudentAttendance).where(
            StudentAttendance.batch_id == batch.id,
            StudentAttendance.attendance_date == payload.attendance_date,
        )
    ).all()
    current_version = max((r.version for r in existing_rows), default=0)

    # Strict conflict detection: never silently overwrite newer server data!
    if payload.base_version != current_version:
        raise AppError(
            409,
            "VERSION_CONFLICT",
            f"Attendance for {payload.attendance_date.isoformat()} was already updated on the server (v{current_version}). Reload latest data before submitting.",
        )

    valid_student_ids = set(
        db.scalars(
            select(Student.id).where(Student.batch_id == batch.id, Student.status == "active")
        ).all()
    )
    existing_map = {r.student_id: r for r in existing_rows}
    next_version = current_version + 1
    now = datetime.now(UTC)

    present_count = 0
    absent_count = 0
    late_count = 0
    newly_absent_ids: list[str] = []

    for rec in payload.records:
        if rec.student_id not in valid_student_ids:
            raise AppError(400, "STUDENT_NOT_IN_BATCH", f"Student {rec.student_id} is not active in this batch.")

        if rec.status == "present":
            present_count += 1
        elif rec.status == "absent":
            absent_count += 1
        elif rec.status == "late":
            late_count += 1

        row = existing_map.get(rec.student_id)
        if row:
            if row.status != "absent" and rec.status == "absent":
                newly_absent_ids.append(rec.student_id)
            row.status = rec.status
            row.marked_by = ctx.user.id
            row.version = next_version
            row.updated_at = now
        else:
            if rec.status == "absent":
                newly_absent_ids.append(rec.student_id)
            db.add(
                StudentAttendance(
                    batch_id=batch.id,
                    student_id=rec.student_id,
                    attendance_date=payload.attendance_date,
                    status=rec.status,
                    marked_by=ctx.user.id,
                    version=next_version,
                    updated_at=now,
                )
            )

    # Notify linked parents for newly absent students
    alerts_created = 0
    if newly_absent_ids:
        parent_rows = db.execute(
            select(Student, Guardian)
            .join(StudentGuardian, StudentGuardian.student_id == Student.id)
            .join(Guardian, Guardian.id == StudentGuardian.guardian_id)
            .where(
                Student.id.in_(newly_absent_ids),
                StudentGuardian.is_active.is_(True),
                Guardian.user_id.is_not(None),
            )
        ).all()
        for st, g in parent_rows:
            if g.user_id:
                db.add(
                    Notification(
                        user_id=g.user_id,
                        title=f"Absent Alert: {st.full_name}",
                        body=f"{st.full_name} was marked absent in {batch.name} on {payload.attendance_date.isoformat()}.",
                        category="attendance_absent",
                        severity="warning",
                        entity_type="student_attendance",
                        entity_id=batch.id,
                        student_id=st.id,
                    )
                )
                alerts_created += 1

    result_payload = {
        "batch_id": batch.id,
        "attendance_date": payload.attendance_date.isoformat(),
        "version": next_version,
        "present_count": present_count,
        "absent_count": absent_count,
        "late_count": late_count,
        "alerts_created": alerts_created,
    }
    db.add(
        IdempotencyKey(
            key=idem_key,
            user_id=ctx.user.id,
            endpoint=f"/api/v1/attendance/batches/{batch.id}/mark",
            response_json=result_payload,
        )
    )
    write_audit(
        db,
        action="attendance.batch_marked",
        entity_type="batch",
        entity_id=batch.id,
        actor=ctx.user,
        actor_role=ctx.role_code,
        request=request,
        after_json=result_payload,
    )
    db.commit()
    return ok(result_payload, request)


@router.get("/attendance/batches/{batch_id}/history")
def get_batch_attendance_history(
    batch_id: str,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "teacher")),
    db: Session = Depends(get_db),
):
    batch = _assert_batch_teacher_or_admin(db, ctx, batch_id)
    rows = db.execute(
        select(
            StudentAttendance.attendance_date,
            func.sum(case((StudentAttendance.status == "present", 1), else_=0)).label("present"),
            func.sum(case((StudentAttendance.status == "absent", 1), else_=0)).label("absent"),
            func.sum(case((StudentAttendance.status == "late", 1), else_=0)).label("late"),
        )
        .where(StudentAttendance.batch_id == batch.id)
        .group_by(StudentAttendance.attendance_date)
        .order_by(StudentAttendance.attendance_date.desc())
        .limit(14)
    ).all()

    return ok(
        [
            {
                "attendance_date": r[0].isoformat(),
                "present": int(r[1] or 0),
                "absent": int(r[2] or 0),
                "late": int(r[3] or 0),
            }
            for r in rows
        ],
        request,
    )


@router.get("/attendance/student/{student_id}")
def get_student_attendance(
    student_id: str,
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    student = db.get(Student, student_id)
    if not student:
        raise AppError(404, "STUDENT_NOT_FOUND", "Student not found.")

    if ctx.role_code == "student" and student.user_id != ctx.user.id:
        raise AppError(403, "PERMISSION_DENIED", "You can only view your own attendance.")
    elif ctx.role_code == "parent":
        allowed = {c["id"] for c in get_linked_children(db, ctx.user.id)}
        if student.id not in allowed:
            raise AppError(403, "CHILD_ACCESS_DENIED", "You can only view linked children.")
    elif ctx.role_code == "teacher":
        if not student.batch_id:
            raise AppError(403, "PERMISSION_DENIED", "Student not in assigned batch.")
        _assert_batch_teacher_or_admin(db, ctx, student.batch_id)

    rows = db.scalars(
        select(StudentAttendance)
        .where(StudentAttendance.student_id == student.id)
        .order_by(StudentAttendance.attendance_date.desc())
        .limit(30)
    ).all()
    total = len(rows)
    present = sum(1 for r in rows if r.status in ("present", "late", "excused"))
    return ok(
        {
            "student_id": student.id,
            "full_name": student.full_name,
            "attendance_pct": round((present / total) * 100, 1) if total > 0 else 100.0,
            "records": [
                {
                    "id": r.id,
                    "attendance_date": r.attendance_date.isoformat(),
                    "status": r.status,
                }
                for r in rows
            ],
        },
        request,
    )


@router.get("/leaves/my")
def list_my_leaves(
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        select(LeaveRequest, Student)
        .outerjoin(Student, Student.id == LeaveRequest.student_id)
        .where(LeaveRequest.applicant_user_id == ctx.user.id)
        .order_by(LeaveRequest.created_at.desc())
        .limit(30)
    ).all()
    return ok(
        [
            {
                "id": lr.id,
                "applicant_name": ctx.user.full_name,
                "student_name": st.full_name if st else None,
                "from_date": lr.from_date.isoformat(),
                "to_date": lr.to_date.isoformat(),
                "reason": lr.reason,
                "status": lr.status,
                "created_at": lr.created_at.isoformat().replace("+00:00", "Z"),
            }
            for lr, st in rows
        ],
        request,
    )


@router.post("/leaves", status_code=201)
def create_leave_request(
    payload: LeaveCreatePayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("teacher", "student", "parent")),
    db: Session = Depends(get_db),
):
    if payload.to_date < payload.from_date:
        raise AppError(422, "INVALID_DATES", "End date cannot be earlier than start date.")

    student_id = payload.student_id
    if ctx.role_code == "student":
        st = db.scalar(select(Student).where(Student.user_id == ctx.user.id))
        if not st:
            raise AppError(404, "STUDENT_PROFILE_MISSING", "Student profile not found.")
        student_id = st.id
    elif ctx.role_code == "parent":
        linked = get_linked_children(db, ctx.user.id)
        allowed = {c["id"] for c in linked}
        if not student_id and linked:
            student_id = linked[0]["id"]
        if not student_id or student_id not in allowed:
            raise AppError(403, "CHILD_ACCESS_DENIED", "Select a linked child for this leave request.")
    else:
        student_id = None

    lr = LeaveRequest(
        applicant_user_id=ctx.user.id,
        student_id=student_id,
        from_date=payload.from_date,
        to_date=payload.to_date,
        reason=payload.reason.strip(),
        status="pending",
    )
    db.add(lr)
    db.flush()
    write_audit(db, action="leave.submitted", entity_type="leave_request", entity_id=lr.id, actor=ctx.user, actor_role=ctx.role_code, request=request)
    db.commit()
    return ok(
        {
            "id": lr.id,
            "applicant_name": ctx.user.full_name,
            "student_name": None,
            "from_date": lr.from_date.isoformat(),
            "to_date": lr.to_date.isoformat(),
            "reason": lr.reason,
            "status": lr.status,
            "created_at": lr.created_at.isoformat().replace("+00:00", "Z"),
        },
        request,
    )


class QrCheckinPayload(BaseModel):
    model_config = ConfigDict(extra="ignore")
    qr_payload: str = Field(min_length=1, max_length=500)


@router.post("/attendance/qr-checkin")
def qr_attendance_checkin(
    payload: QrCheckinPayload,
    request: Request,
    background_tasks: BackgroundTasks,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "teacher")),
    db: Session = Depends(get_db),
):
    raw = payload.qr_payload.strip()
    student = None
    # Supports "ACC-SIG:{student_id}:{hmac}", "ACC-STU:{student_id}:{admission_number}", "ashwin-student:{student_id}:{adm}", "ACC:{adm}:{student_id}", student_id, or plain admission_number
    parts = [p.strip() for p in raw.split(":")]
    if len(parts) >= 3 and parts[0].upper() == "ACC-SIG":
        student = db.get(Student, parts[1])
        if not student:
            raise AppError(404, "STUDENT_NOT_FOUND", "No student matched this signed QR code.")
        if not verify_student_qr_signature(student.id, student.admission_number, parts[2]):
            raise AppError(403, "INVALID_QR_SIGNATURE", "Invalid or forged student QR signature.")
    elif len(parts) >= 2 and parts[0].upper() in ("ACC-STU", "ASHWIN-STUDENT"):
        student = db.get(Student, parts[1])
        if not student and len(parts) >= 3 and parts[2]:
            student = db.scalar(select(Student).where(func.upper(Student.admission_number) == parts[2].upper()))
    elif len(parts) >= 3 and parts[0].upper() == "ACC":
        student = db.get(Student, parts[2])
        if not student and parts[1]:
            student = db.scalar(select(Student).where(func.upper(Student.admission_number) == parts[1].upper()))
    if not student:
        student = db.get(Student, raw)
    if not student:
        student = db.scalar(select(Student).where(func.upper(Student.admission_number) == raw.upper()))
    if not student:
        raise AppError(404, "STUDENT_NOT_FOUND", f"No student matched QR/ID: {raw[:60]}")
    if student.status != "active":
        raise AppError(400, "STUDENT_INACTIVE", f"{student.full_name} ({student.admission_number}) is {student.status}, not active.")
    if not student.batch_id:
        raise AppError(400, "NO_BATCH", f"{student.full_name} is not assigned to a batch yet.")
    if ctx.role_code == "teacher":
        _assert_batch_teacher_or_admin(db, ctx, student.batch_id)

    today = date.today()
    now = datetime.now(UTC)
    existing = db.scalar(
        select(StudentAttendance).where(
            StudentAttendance.batch_id == student.batch_id,
            StudentAttendance.student_id == student.id,
            StudentAttendance.attendance_date == today,
        )
    )
    if existing:
        existing.status = "present"
        existing.marked_by = ctx.user.id
        existing.version += 1
        existing.updated_at = now
    else:
        db.add(
            StudentAttendance(
                batch_id=student.batch_id,
                student_id=student.id,
                attendance_date=today,
                status="present",
                marked_by=ctx.user.id,
                version=1,
                updated_at=now,
            )
        )

    parent_ids = list(
        db.scalars(
            select(Guardian.user_id)
            .join(StudentGuardian, StudentGuardian.guardian_id == Guardian.id)
            .where(
                StudentGuardian.student_id == student.id,
                StudentGuardian.is_active.is_(True),
                Guardian.user_id.is_not(None),
            )
        ).all()
    )
    if parent_ids:
        dispatch_notifications(
            db,
            title="QR Attendance Check-In",
            body=f"{student.full_name} checked in Present at {datetime.now(UTC).strftime('%H:%M')} UTC.",
            category="attendance_present",
            severity="info",
            recipients=[(pid, "parent", student.id) for pid in parent_ids if pid],
            sender_id=ctx.user.id,
            sender_name=ctx.user.full_name,
            sender_role=ctx.role_code,
            batch_id=student.batch_id,
            entity_type="attendance",
            entity_id=student.id,
            background_tasks=background_tasks,
        )
    write_audit(db, action="attendance.qr_checkin", entity_type="student", entity_id=student.id, actor=ctx.user, actor_role=ctx.role_code, request=request)
    db.commit()
    return ok(
        {
            "student_id": student.id,
            "student_name": student.full_name,
            "admission_number": student.admission_number,
            "status": "present",
            "attendance_date": today.isoformat(),
        },
        request,
    )
