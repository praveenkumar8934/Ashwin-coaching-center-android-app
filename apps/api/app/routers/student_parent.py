from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import AuthContext, get_auth_context, get_linked_children
from app.core.exceptions import AppError
from app.core.responses import ok
from app.models import (
    Batch,
    BatchSubject,
    Exam,
    ExamResult,
    StaffProfile,
    Student,
    TimetableSlot,
    User,
)

router = APIRouter(prefix="/api/v1", tags=["Phase 6 & 7 — Student & Parent"])

DAY_NAMES = {
    1: "Monday",
    2: "Tuesday",
    3: "Wednesday",
    4: "Thursday",
    5: "Friday",
    6: "Saturday",
    7: "Sunday",
}


def _assert_student_or_parent_access(db: Session, ctx: AuthContext, student_id: str) -> Student:
    student = db.get(Student, student_id)
    if not student:
        raise AppError(404, "STUDENT_NOT_FOUND", "Student not found.")

    if ctx.role_code in ("owner", "admin", "receptionist", "accountant"):
        return student

    if ctx.role_code == "student":
        if student.user_id != ctx.user.id:
            raise AppError(403, "PERMISSION_DENIED", "You can only access your own records.")
        return student

    if ctx.role_code == "parent":
        allowed = {c["id"] for c in get_linked_children(db, ctx.user.id)}
        if student.id not in allowed:
            raise AppError(403, "CHILD_ACCESS_DENIED", "You can only access children linked to your account.")
        return student

    if ctx.role_code == "teacher":
        staff = db.scalar(select(StaffProfile).where(StaffProfile.user_id == ctx.user.id))
        if staff and student.batch_id:
            assigned = db.scalar(
                select(BatchSubject.id).where(
                    BatchSubject.batch_id == student.batch_id,
                    BatchSubject.teacher_staff_id == staff.id,
                )
            )
            if assigned:
                return student
        raise AppError(403, "PERMISSION_DENIED", "Student is not in your assigned batches.")

    raise AppError(403, "PERMISSION_DENIED", "Not authorized.")


@router.get("/timetable/student/{student_id}")
def get_student_timetable(
    student_id: str,
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    student = _assert_student_or_parent_access(db, ctx, student_id)
    batch = db.get(Batch, student.batch_id) if student.batch_id else None
    if not batch:
        return ok({"student_id": student.id, "batch_name": "Unassigned", "slots": []}, request)

    rows = db.execute(
        select(TimetableSlot, StaffProfile, User)
        .outerjoin(StaffProfile, StaffProfile.id == TimetableSlot.teacher_staff_id)
        .outerjoin(User, User.id == StaffProfile.user_id)
        .where(TimetableSlot.batch_id == batch.id)
        .order_by(TimetableSlot.day_of_week.asc(), TimetableSlot.start_time.asc())
    ).all()

    return ok(
        {
            "student_id": student.id,
            "batch_name": batch.name,
            "slots": [
                {
                    "id": slot.id,
                    "day_of_week": slot.day_of_week,
                    "day_name": DAY_NAMES.get(slot.day_of_week, "Day"),
                    "subject_name": slot.subject_name,
                    "teacher_name": u.full_name if u else "Faculty",
                    "room_name": slot.room_name,
                    "start_time": slot.start_time.strftime("%H:%M"),
                    "end_time": slot.end_time.strftime("%H:%M"),
                }
                for slot, _sp, u in rows
            ],
        },
        request,
    )


@router.get("/students/{student_id}/exams-and-results")
def get_student_exams_and_results(
    student_id: str,
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    student = _assert_student_or_parent_access(db, ctx, student_id)
    if not student.batch_id:
        return ok({"upcoming_exams": [], "published_results": []}, request)

    today = date.today()
    upcoming = db.scalars(
        select(Exam)
        .where(Exam.batch_id == student.batch_id, Exam.exam_date >= today, Exam.status == "scheduled")
        .order_by(Exam.exam_date.asc())
    ).all()

    # Unpublished exam results are strictly hidden from students and parents!
    result_rows = db.execute(
        select(ExamResult, Exam)
        .join(Exam, Exam.id == ExamResult.exam_id)
        .where(ExamResult.student_id == student.id, Exam.status == "published")
        .order_by(Exam.exam_date.desc())
    ).all()

    return ok(
        {
            "upcoming_exams": [
                {
                    "id": ex.id,
                    "title": ex.title,
                    "subject_name": ex.subject_name,
                    "exam_date": ex.exam_date.isoformat(),
                    "max_marks": float(ex.max_marks),
                }
                for ex in upcoming
            ],
            "published_results": [
                {
                    "exam_id": ex.id,
                    "exam_title": ex.title,
                    "subject_name": ex.subject_name,
                    "exam_date": ex.exam_date.isoformat(),
                    "marks_obtained": float(res.marks_obtained) if res.marks_obtained is not None else None,
                    "max_marks": float(ex.max_marks),
                    "is_absent": res.is_absent,
                }
                for res, ex in result_rows
            ],
        },
        request,
    )
