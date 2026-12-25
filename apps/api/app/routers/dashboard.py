from __future__ import annotations

from datetime import UTC, date, datetime

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import AuthContext, get_linked_children, require_roles
from app.core.exceptions import AppError
from app.core.responses import ok
from app.models import (
    Announcement,
    Batch,
    BatchSubject,
    Enquiry,
    Exam,
    ExamResult,
    FeeInvoice,
    HomeworkAssignment,
    HomeworkSubmission,
    LeaveRequest,
    Notification,
    Payment,
    StaffProfile,
    Student,
    StudentAttendance,
    TimetableSlot,
    User,
)

router = APIRouter(prefix="/api/v1/dashboard", tags=["Role Dashboards"])


def _build_student_summary(db: Session, student: Student) -> dict:
    today = date.today()
    dow = today.isoweekday()
    batch = db.get(Batch, student.batch_id) if student.batch_id else None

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
    att_pct = round((present_att / total_att) * 100, 1) if total_att > 0 else 100.0

    pending_fee = (
        db.scalar(
            select(func.coalesce(func.sum(FeeInvoice.balance_paise), 0)).where(
                FeeInvoice.student_id == student.id,
                FeeInvoice.status.in_(["issued", "partially_paid", "overdue"]),
            )
        )
        or 0
    )

    pending_hw = 0
    upcoming_exams = 0
    schedule = []
    if student.batch_id:
        hw_ids = list(
            db.scalars(
                select(HomeworkAssignment.id).where(
                    HomeworkAssignment.batch_id == student.batch_id,
                    HomeworkAssignment.status == "published",
                )
            ).all()
        )
        if hw_ids:
            submitted = (
                db.scalar(
                    select(func.count(HomeworkSubmission.id)).where(
                        HomeworkSubmission.homework_id.in_(hw_ids),
                        HomeworkSubmission.student_id == student.id,
                    )
                )
                or 0
            )
            pending_hw = max(0, len(hw_ids) - int(submitted))

        upcoming_exams = (
            db.scalar(
                select(func.count(Exam.id)).where(
                    Exam.batch_id == student.batch_id,
                    Exam.exam_date >= today,
                    Exam.status == "scheduled",
                )
            )
            or 0
        )

        slot_rows = db.execute(
            select(TimetableSlot, StaffProfile, User)
            .outerjoin(StaffProfile, StaffProfile.id == TimetableSlot.teacher_staff_id)
            .outerjoin(User, User.id == StaffProfile.user_id)
            .where(TimetableSlot.batch_id == student.batch_id, TimetableSlot.day_of_week == dow)
            .order_by(TimetableSlot.start_time.asc())
        ).all()
        schedule = [
            {
                "id": slot.id,
                "subject_name": slot.subject_name,
                "teacher_name": u.full_name if u else "Faculty",
                "start_time": slot.start_time.strftime("%H:%M"),
                "end_time": slot.end_time.strftime("%H:%M"),
                "room_name": slot.room_name,
            }
            for slot, _sp, u in slot_rows
        ]

    result_rows = db.execute(
        select(ExamResult, Exam)
        .join(Exam, Exam.id == ExamResult.exam_id)
        .where(ExamResult.student_id == student.id, Exam.status == "published")
        .order_by(Exam.exam_date.desc())
        .limit(5)
    ).all()
    recent_results = [
        {
            "exam_title": ex.title,
            "subject_name": ex.subject_name,
            "marks_obtained": float(res.marks_obtained) if res.marks_obtained is not None else None,
            "max_marks": float(ex.max_marks),
            "is_absent": res.is_absent,
        }
        for res, ex in result_rows
    ]

    anns = db.scalars(select(Announcement).order_by(Announcement.published_at.desc()).limit(3)).all()
    return {
        "student_id": student.id,
        "admission_number": student.admission_number,
        "full_name": student.full_name,
        "grade_name": student.grade_name,
        "batch_name": batch.name if batch else "Unassigned",
        "attendance_pct": att_pct,
        "pending_homework_count": int(pending_hw),
        "upcoming_exams_count": int(upcoming_exams),
        "pending_fee_paise": int(pending_fee),
        "today_schedule": schedule,
        "recent_results": recent_results,
        "latest_announcements": [
            {
                "id": a.id,
                "title": a.title,
                "body": a.body,
                "priority": a.priority,
                "published_at": a.published_at.isoformat().replace("+00:00", "Z"),
            }
            for a in anns
        ],
    }


@router.get("/admin")
def admin_dashboard(
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "accountant", "receptionist")),
    db: Session = Depends(get_db),
):
    today = date.today()
    month_start = datetime(today.year, today.month, 1, tzinfo=UTC)

    counts_row = db.execute(
        select(
            select(func.count(Student.id)).scalar_subquery().label("total_students"),
            select(func.count(Student.id)).where(Student.status == "active").scalar_subquery().label("active_students"),
            select(func.count(StaffProfile.id)).where(StaffProfile.is_teacher.is_(True)).scalar_subquery().label("total_teachers"),
            select(func.count(StudentAttendance.id))
            .where(StudentAttendance.attendance_date == today, StudentAttendance.status.in_(["present", "late"]))
            .scalar_subquery()
            .label("present_today"),
            select(func.count(StudentAttendance.id))
            .where(StudentAttendance.attendance_date == today, StudentAttendance.status == "absent")
            .scalar_subquery()
            .label("absent_today"),
            select(func.coalesce(func.sum(Payment.amount_paise), 0))
            .where(Payment.status == "captured", Payment.paid_at >= month_start)
            .scalar_subquery()
            .label("monthly_collection"),
            select(func.coalesce(func.sum(FeeInvoice.balance_paise), 0))
            .where(FeeInvoice.status.in_(["issued", "partially_paid", "overdue"]))
            .scalar_subquery()
            .label("pending_fees"),
            select(func.count(Exam.id))
            .where(Exam.exam_date >= today, Exam.status == "scheduled")
            .scalar_subquery()
            .label("upcoming_exams"),
            select(func.count(Enquiry.id))
            .where(Enquiry.status.notin_(["converted", "lost"]))
            .scalar_subquery()
            .label("open_enquiries"),
            select(func.count(LeaveRequest.id))
            .where(LeaveRequest.status == "pending")
            .scalar_subquery()
            .label("pending_leaves"),
        )
    ).one()

    total_students = counts_row.total_students or 0
    active_students = counts_row.active_students or 0
    inactive_students = max(0, int(total_students) - int(active_students))
    total_teachers = counts_row.total_teachers or 0
    present_today = counts_row.present_today or 0
    absent_today = counts_row.absent_today or 0
    marked_today = present_today + absent_today
    att_pct = round((present_today / marked_today) * 100, 1) if marked_today > 0 else 0.0
    monthly_collection = counts_row.monthly_collection or 0
    pending_fees = counts_row.pending_fees or 0
    upcoming_exams = counts_row.upcoming_exams or 0
    open_enquiries = counts_row.open_enquiries or 0
    pending_leaves = counts_row.pending_leaves or 0

    recent_rows = db.execute(
        select(Student, Batch)
        .outerjoin(Batch, Batch.id == Student.batch_id)
        .order_by(Student.admission_date.desc())
        .limit(5)
    ).all()

    return ok(
        {
            "total_students": int(total_students),
            "active_students": int(active_students),
            "inactive_students": int(inactive_students),
            "total_teachers": int(total_teachers),
            "today_attendance_pct": att_pct,
            "present_today": int(present_today),
            "absent_today": int(absent_today),
            "monthly_collection_paise": int(monthly_collection),
            "pending_fees_paise": int(pending_fees),
            "upcoming_exams": int(upcoming_exams),
            "open_enquiries": int(open_enquiries),
            "pending_leave_requests": int(pending_leaves),
            "recent_admissions": [
                {
                    "id": s.id,
                    "full_name": s.full_name,
                    "admission_number": s.admission_number,
                    "batch_name": b.name if b else "Unassigned",
                    "admission_date": s.admission_date.isoformat(),
                }
                for s, b in recent_rows
            ],
        },
        request,
    )


@router.get("/teacher")
def teacher_dashboard(
    request: Request,
    ctx: AuthContext = Depends(require_roles("teacher")),
    db: Session = Depends(get_db),
):
    staff = db.scalar(select(StaffProfile).where(StaffProfile.user_id == ctx.user.id))
    if not staff:
        raise AppError(404, "STAFF_PROFILE_MISSING", "Teacher profile not configured.")

    today = date.today()
    dow = today.isoweekday()

    bs_rows = db.execute(
        select(Batch, BatchSubject.subject_name)
        .join(BatchSubject, BatchSubject.batch_id == Batch.id)
        .where(BatchSubject.teacher_staff_id == staff.id)
    ).all()

    assigned_batches = []
    batch_ids = set()
    for batch, subj in bs_rows:
        batch_ids.add(batch.id)
        cnt = db.scalar(select(func.count(Student.id)).where(Student.batch_id == batch.id, Student.status == "active")) or 0
        assigned_batches.append(
            {
                "id": batch.id,
                "name": batch.name,
                "grade_name": batch.grade_name,
                "subject_name": subj,
                "student_count": int(cnt),
            }
        )

    slot_rows = db.execute(
        select(TimetableSlot, Batch)
        .join(Batch, Batch.id == TimetableSlot.batch_id)
        .where(TimetableSlot.teacher_staff_id == staff.id, TimetableSlot.day_of_week == dow)
        .order_by(TimetableSlot.start_time.asc())
    ).all()
    today_schedule = []
    for slot, batch in slot_rows:
        marked = (
            db.scalar(
                select(func.count(StudentAttendance.id)).where(
                    StudentAttendance.batch_id == batch.id,
                    StudentAttendance.attendance_date == today,
                )
            )
            or 0
        ) > 0
        today_schedule.append(
            {
                "id": slot.id,
                "batch_id": batch.id,
                "batch_name": batch.name,
                "subject_name": slot.subject_name,
                "start_time": slot.start_time.strftime("%H:%M"),
                "end_time": slot.end_time.strftime("%H:%M"),
                "room_name": slot.room_name,
                "attendance_marked": marked,
            }
        )

    pending_reviews = 0
    upcoming_exams = 0
    if batch_ids:
        pending_reviews = (
            db.scalar(
                select(func.count(HomeworkSubmission.id))
                .join(HomeworkAssignment, HomeworkAssignment.id == HomeworkSubmission.homework_id)
                .where(HomeworkAssignment.batch_id.in_(batch_ids), HomeworkSubmission.status == "submitted")
            )
            or 0
        )
        upcoming_exams = (
            db.scalar(
                select(func.count(Exam.id)).where(
                    Exam.batch_id.in_(batch_ids),
                    Exam.exam_date >= today,
                    Exam.status == "scheduled",
                )
            )
            or 0
        )

    unread = (
        db.scalar(
            select(func.count(Notification.id)).where(Notification.user_id == ctx.user.id, Notification.read_at.is_(None))
        )
        or 0
    )

    return ok(
        {
            "teacher_name": ctx.user.full_name,
            "employee_code": staff.employee_code,
            "assigned_batches": assigned_batches,
            "today_schedule": today_schedule,
            "pending_homework_reviews": int(pending_reviews),
            "upcoming_exams": int(upcoming_exams),
            "unread_notifications": int(unread),
        },
        request,
    )


@router.get("/student")
def student_dashboard(
    request: Request,
    ctx: AuthContext = Depends(require_roles("student")),
    db: Session = Depends(get_db),
):
    student = db.scalar(select(Student).where(Student.user_id == ctx.user.id))
    if not student:
        raise AppError(404, "STUDENT_PROFILE_MISSING", "No student profile linked to this account.")
    return ok(_build_student_summary(db, student), request)


@router.get("/parent")
def parent_dashboard(
    request: Request,
    student_id: str | None = Query(default=None),
    ctx: AuthContext = Depends(require_roles("parent")),
    db: Session = Depends(get_db),
):
    children = get_linked_children(db, ctx.user.id)
    selected_child = None
    if children:
        allowed_ids = {c["id"] for c in children}
        target_id = student_id or children[0]["id"]
        if target_id not in allowed_ids:
            # Strict parent-child scope check!
            raise AppError(403, "CHILD_ACCESS_DENIED", "You can only access children linked to your account.")
        st = db.get(Student, target_id)
        if st:
            selected_child = _build_student_summary(db, st)

    unread_absent = (
        db.scalar(
            select(func.count(Notification.id)).where(
                Notification.user_id == ctx.user.id,
                Notification.category == "attendance_absent",
                Notification.read_at.is_(None),
            )
        )
        or 0
    )

    return ok(
        {
            "children": children,
            "selected_child": selected_child,
            "unread_absent_alerts": int(unread_absent),
        },
        request,
    )
