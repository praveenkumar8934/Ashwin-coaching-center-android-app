from __future__ import annotations

from datetime import UTC, date, datetime
from typing import Literal
from urllib.parse import urlparse

from fastapi import APIRouter, BackgroundTasks, Depends, Query, Request
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import AuthContext, require_roles, write_audit
from app.core.exceptions import AppError
from app.core.responses import ok
from app.models import (
    AuditLog,
    Batch,
    BatchSubject,
    Exam,
    ExamResult,
    Expense,
    HomeworkAssignment,
    HomeworkSubmission,
    Notification,
    PracticeQuiz,
    QuizAttempt,
    QuizQuestion,
    StaffProfile,
    Student,
    StudentDoubt,
    StudyMaterial,
    SyllabusTopic,
)
from app.services.notifications import (
    dispatch_notifications,
    resolve_batch_student_and_parent_users,
)

router = APIRouter(prefix="/api/v1", tags=["Advanced Admin & Teacher Operations"])


class ExpenseCreatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    category: str = Field(min_length=2, max_length=60)
    description: str = Field(min_length=3, max_length=255)
    amount_paise: int = Field(gt=0, le=50_000_000)
    expense_date: date = Field(default_factory=date.today)
    payment_mode: Literal["cash", "upi", "bank_transfer", "card"] = "cash"


class ExamCreatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    batch_id: str
    title: str = Field(min_length=2, max_length=150)
    subject_name: str = Field(min_length=2, max_length=80)
    exam_date: date
    max_marks: float = Field(gt=0, le=1000)


class ExamMarkItem(BaseModel):
    model_config = ConfigDict(extra="forbid")
    student_id: str
    marks_obtained: float | None = Field(default=None, ge=0)
    is_absent: bool = False


class ExamMarksSavePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    entries: list[ExamMarkItem] = Field(min_length=1, max_length=300)


class HomeworkCreatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    batch_id: str
    subject_name: str = Field(min_length=2, max_length=80)
    title: str = Field(min_length=3, max_length=180)
    due_date: date


class HomeworkGradePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    score: float = Field(ge=0, le=100)
    feedback: str = Field(default="", max_length=500)


class MaterialCreatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    batch_id: str
    subject_name: str = Field(min_length=2, max_length=80)
    title: str = Field(min_length=3, max_length=180)
    description: str = Field(default="", max_length=500)
    material_type: Literal["pdf", "video", "worksheet", "syllabus"] = "pdf"
    resource_url: str = Field(min_length=8, max_length=500)


class DoubtAnswerPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    answer: str = Field(min_length=3, max_length=2000)
    answer_attachment_url: str | None = Field(default=None, max_length=500)


class SyllabusCreatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    batch_id: str
    subject_name: str = Field(min_length=2, max_length=80)
    title: str = Field(min_length=3, max_length=180)


def _teacher_batch_ids(db: Session, user_id: str) -> list[str]:
    staff = db.scalar(select(StaffProfile).where(StaffProfile.user_id == user_id))
    if not staff:
        return []
    b1 = list(db.scalars(select(Batch.id).where(Batch.primary_teacher_id == staff.id)).all())
    b2 = list(db.scalars(select(BatchSubject.batch_id).where(BatchSubject.teacher_staff_id == staff.id)).all())
    return list(set(b1 + b2))


# ---------------------------------------------------------------------------
# Expenses (Admin / Accountant)
# ---------------------------------------------------------------------------

@router.get("/expenses")
def list_expenses(
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "accountant")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(select(Expense).order_by(Expense.expense_date.desc(), Expense.created_at.desc()).limit(50)).all()
    total_paise = sum(e.amount_paise for e in rows)
    return ok(
        {
            "total_paise": int(total_paise),
            "items": [
                {
                    "id": e.id,
                    "category": e.category,
                    "description": e.description,
                    "amount_paise": e.amount_paise,
                    "expense_date": e.expense_date.isoformat(),
                    "payment_mode": e.payment_mode,
                }
                for e in rows
            ],
        },
        request,
    )


@router.post("/expenses", status_code=201)
def create_expense(
    payload: ExpenseCreatePayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "accountant")),
    db: Session = Depends(get_db),
):
    exp = Expense(
        category=payload.category.strip(),
        description=payload.description.strip(),
        amount_paise=payload.amount_paise,
        expense_date=payload.expense_date,
        payment_mode=payload.payment_mode,
        recorded_by=ctx.user.id,
    )
    db.add(exp)
    db.flush()
    write_audit(db, action="expense.recorded", entity_type="expense", entity_id=exp.id, actor=ctx.user, actor_role=ctx.role_code, request=request, after_json={"amount_paise": exp.amount_paise, "category": exp.category})
    db.commit()
    return ok(
        {
            "id": exp.id,
            "category": exp.category,
            "description": exp.description,
            "amount_paise": exp.amount_paise,
            "expense_date": exp.expense_date.isoformat(),
            "payment_mode": exp.payment_mode,
        },
        request,
    )


# ---------------------------------------------------------------------------
# Examinations, Bulk Marks Entry & Publish (Admin + Teacher)
# ---------------------------------------------------------------------------

@router.get("/exams")
def list_exams(
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "teacher")),
    db: Session = Depends(get_db),
):
    stmt = select(Exam, Batch).join(Batch, Batch.id == Exam.batch_id)
    if ctx.role_code == "teacher":
        bids = _teacher_batch_ids(db, ctx.user.id)
        if not bids:
            return ok([], request)
        stmt = stmt.where(Exam.batch_id.in_(bids))

    rows = db.execute(stmt.order_by(Exam.exam_date.desc())).all()
    return ok(
        [
            {
                "id": ex.id,
                "batch_id": b.id,
                "batch_name": b.name,
                "title": ex.title,
                "subject_name": ex.subject_name,
                "exam_date": ex.exam_date.isoformat(),
                "max_marks": float(ex.max_marks),
                "status": ex.status,
            }
            for ex, b in rows
        ],
        request,
    )


@router.post("/exams", status_code=201)
def create_exam(
    payload: ExamCreatePayload,
    request: Request,
    background_tasks: BackgroundTasks,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "teacher")),
    db: Session = Depends(get_db),
):
    batch = db.get(Batch, payload.batch_id)
    if not batch:
        raise AppError(404, "BATCH_NOT_FOUND", "Batch not found.")
    if ctx.role_code == "teacher" and batch.id not in _teacher_batch_ids(db, ctx.user.id):
        raise AppError(403, "BATCH_ACCESS_DENIED", "You can only add syllabus topics to assigned batches.")
    if ctx.role_code == "teacher" and batch.id not in _teacher_batch_ids(db, ctx.user.id):
        raise AppError(403, "BATCH_ACCESS_DENIED", "You can only create exams for assigned batches.")

    ex = Exam(
        batch_id=batch.id,
        title=payload.title.strip(),
        subject_name=payload.subject_name.strip(),
        exam_date=payload.exam_date,
        max_marks=payload.max_marks,
        status="scheduled",
    )
    db.add(ex)
    db.flush()
    dispatch_notifications(
        db,
        title=f"Exam Scheduled: {ex.title}",
        body=f"{ex.subject_name} exam for {batch.name} is scheduled on {ex.exam_date.isoformat()} (Max {int(ex.max_marks)} marks).",
        category="exam",
        severity="info",
        recipients=resolve_batch_student_and_parent_users(db, batch.id),
        sender_id=ctx.user.id,
        sender_name=ctx.user.full_name,
        sender_role=ctx.role_code,
        batch_id=batch.id,
        entity_type="exam",
        entity_id=ex.id,
        background_tasks=background_tasks,
    )
    write_audit(db, action="exam.created", entity_type="exam", entity_id=ex.id, actor=ctx.user, actor_role=ctx.role_code, request=request)
    db.commit()
    return ok(
        {
            "id": ex.id,
            "batch_id": batch.id,
            "batch_name": batch.name,
            "title": ex.title,
            "subject_name": ex.subject_name,
            "exam_date": ex.exam_date.isoformat(),
            "max_marks": float(ex.max_marks),
            "status": ex.status,
        },
        request,
    )


@router.get("/exams/{exam_id}/marks")
def get_exam_marks_roster(
    exam_id: str,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "teacher")),
    db: Session = Depends(get_db),
):
    ex = db.get(Exam, exam_id)
    if not ex:
        raise AppError(404, "EXAM_NOT_FOUND", "Exam not found.")
    if ctx.role_code == "teacher" and ex.batch_id not in _teacher_batch_ids(db, ctx.user.id):
        raise AppError(403, "BATCH_ACCESS_DENIED", "Not assigned to this exam's batch.")

    students = db.scalars(
        select(Student).where(Student.batch_id == ex.batch_id, Student.status == "active").order_by(Student.full_name.asc())
    ).all()
    existing = db.scalars(select(ExamResult).where(ExamResult.exam_id == ex.id)).all()
    res_map = {r.student_id: r for r in existing}
    batch = db.get(Batch, ex.batch_id)

    return ok(
        {
            "exam": {
                "id": ex.id,
                "batch_id": ex.batch_id,
                "batch_name": batch.name if batch else "",
                "title": ex.title,
                "subject_name": ex.subject_name,
                "exam_date": ex.exam_date.isoformat(),
                "max_marks": float(ex.max_marks),
                "status": ex.status,
            },
            "entries": [
                {
                    "student_id": s.id,
                    "admission_number": s.admission_number,
                    "full_name": s.full_name,
                    "marks_obtained": float(res_map[s.id].marks_obtained) if s.id in res_map and res_map[s.id].marks_obtained is not None else None,
                    "is_absent": res_map[s.id].is_absent if s.id in res_map else False,
                }
                for s in students
            ],
        },
        request,
    )


@router.put("/exams/{exam_id}/marks")
def save_exam_marks(
    exam_id: str,
    payload: ExamMarksSavePayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "teacher")),
    db: Session = Depends(get_db),
):
    ex = db.get(Exam, exam_id)
    if not ex:
        raise AppError(404, "EXAM_NOT_FOUND", "Exam not found.")
    if ctx.role_code == "teacher" and ex.batch_id not in _teacher_batch_ids(db, ctx.user.id):
        raise AppError(403, "BATCH_ACCESS_DENIED", "Not assigned to this exam's batch.")

    existing = {r.student_id: r for r in db.scalars(select(ExamResult).where(ExamResult.exam_id == ex.id)).all()}
    valid_sids = set(db.scalars(select(Student.id).where(Student.batch_id == ex.batch_id)).all())
    max_m = float(ex.max_marks)

    for entry in payload.entries:
        if entry.student_id not in valid_sids:
            raise AppError(403, "STUDENT_NOT_IN_BATCH", "Student does not belong to this exam's batch.")
        if not entry.is_absent and entry.marks_obtained is not None and entry.marks_obtained > max_m:
            raise AppError(422, "MARKS_EXCEED_MAX", f"Marks cannot exceed max marks ({max_m}).")
        row = existing.get(entry.student_id)
        if row:
            row.is_absent = entry.is_absent
            row.marks_obtained = None if entry.is_absent else entry.marks_obtained
        else:
            db.add(
                ExamResult(
                    exam_id=ex.id,
                    student_id=entry.student_id,
                    is_absent=entry.is_absent,
                    marks_obtained=None if entry.is_absent else entry.marks_obtained,
                )
            )
    db.commit()
    return ok({"saved": len(payload.entries)}, request)


@router.post("/exams/{exam_id}/publish")
def publish_exam_results(
    exam_id: str,
    request: Request,
    background_tasks: BackgroundTasks,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    ex = db.get(Exam, exam_id)
    if not ex:
        raise AppError(404, "EXAM_NOT_FOUND", "Exam not found.")
    ex.status = "published"
    dispatch_notifications(
        db,
        title=f"Results Published: {ex.title}",
        body=f"Your {ex.subject_name} marks for {ex.title} are now live.",
        category="result",
        severity="success",
        recipients=resolve_batch_student_and_parent_users(db, ex.batch_id),
        sender_id=ctx.user.id,
        sender_name=ctx.user.full_name,
        sender_role=ctx.role_code,
        batch_id=ex.batch_id,
        entity_type="exam",
        entity_id=ex.id,
        background_tasks=background_tasks,
    )
    write_audit(db, action="exam.published", entity_type="exam", entity_id=ex.id, actor=ctx.user, actor_role=ctx.role_code, request=request)
    db.commit()
    return ok({"id": ex.id, "status": ex.status}, request)


# ---------------------------------------------------------------------------
# Homework Management & Grading (Teacher + Admin)
# ---------------------------------------------------------------------------

@router.get("/homework/manage")
def manage_homework(
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "teacher")),
    db: Session = Depends(get_db),
):
    stmt = select(HomeworkAssignment, Batch).join(Batch, Batch.id == HomeworkAssignment.batch_id)
    if ctx.role_code == "teacher":
        bids = _teacher_batch_ids(db, ctx.user.id)
        if not bids:
            return ok([], request)
        stmt = stmt.where(HomeworkAssignment.batch_id.in_(bids))

    rows = db.execute(stmt.order_by(HomeworkAssignment.due_date.desc())).all()
    sub_counts = dict(
        db.execute(
            select(HomeworkSubmission.homework_id, func.count(HomeworkSubmission.id)).group_by(HomeworkSubmission.homework_id)
        ).all()
    )
    return ok(
        [
            {
                "id": hw.id,
                "batch_id": b.id,
                "batch_name": b.name,
                "subject_name": hw.subject_name,
                "title": hw.title,
                "due_date": hw.due_date.isoformat(),
                "submission_count": int(sub_counts.get(hw.id, 0)),
            }
            for hw, b in rows
        ],
        request,
    )


@router.post("/homework", status_code=201)
def create_homework(
    payload: HomeworkCreatePayload,
    request: Request,
    background_tasks: BackgroundTasks,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "teacher")),
    db: Session = Depends(get_db),
):
    batch = db.get(Batch, payload.batch_id)
    if not batch:
        raise AppError(404, "BATCH_NOT_FOUND", "Batch not found.")
    if ctx.role_code == "teacher" and batch.id not in _teacher_batch_ids(db, ctx.user.id):
        raise AppError(403, "BATCH_ACCESS_DENIED", "You can only add syllabus topics to assigned batches.")
    if ctx.role_code == "teacher" and batch.id not in _teacher_batch_ids(db, ctx.user.id):
        raise AppError(403, "BATCH_ACCESS_DENIED", "You can only assign homework to your batches.")

    hw = HomeworkAssignment(
        batch_id=batch.id,
        subject_name=payload.subject_name.strip(),
        title=payload.title.strip(),
        due_date=payload.due_date,
        status="published",
    )
    db.add(hw)
    db.flush()
    dispatch_notifications(
        db,
        title=f"New Homework Assigned: {hw.subject_name}",
        body=f"{ctx.user.full_name} assigned \"{hw.title}\" for {batch.name}. Due {hw.due_date.isoformat()}.",
        category="homework",
        severity="info",
        recipients=resolve_batch_student_and_parent_users(db, batch.id),
        sender_id=ctx.user.id,
        sender_name=ctx.user.full_name,
        sender_role=ctx.role_code,
        batch_id=batch.id,
        entity_type="homework",
        entity_id=hw.id,
        background_tasks=background_tasks,
    )
    db.commit()
    return ok({"id": hw.id, "title": hw.title, "batch_name": batch.name, "due_date": hw.due_date.isoformat()}, request)


@router.get("/homework/{homework_id}/submissions")
def list_homework_submissions(
    homework_id: str,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "teacher")),
    db: Session = Depends(get_db),
):
    hw = db.get(HomeworkAssignment, homework_id)
    if not hw:
        raise AppError(404, "HOMEWORK_NOT_FOUND", "Homework not found.")
    if ctx.role_code == "teacher" and hw.batch_id not in _teacher_batch_ids(db, ctx.user.id):
        raise AppError(403, "BATCH_ACCESS_DENIED", "Not assigned to this batch.")

    rows = db.execute(
        select(HomeworkSubmission, Student)
        .join(Student, Student.id == HomeworkSubmission.student_id)
        .where(HomeworkSubmission.homework_id == hw.id)
        .order_by(HomeworkSubmission.submitted_at.desc())
    ).all()
    return ok(
        [
            {
                "id": sub.id,
                "student_name": st.full_name,
                "admission_number": st.admission_number,
                "text_answer": sub.text_answer or "",
                "status": sub.status,
                "score": float(sub.score) if sub.score is not None else None,
                "feedback": sub.feedback,
            }
            for sub, st in rows
        ],
        request,
    )


@router.patch("/homework/submissions/{submission_id}/grade")
def grade_homework_submission(
    submission_id: str,
    payload: HomeworkGradePayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "teacher")),
    db: Session = Depends(get_db),
):
    sub = db.get(HomeworkSubmission, submission_id)
    if not sub:
        raise AppError(404, "SUBMISSION_NOT_FOUND", "Submission not found.")
    hw = db.get(HomeworkAssignment, sub.homework_id)
    if ctx.role_code == "teacher" and (not hw or hw.batch_id not in _teacher_batch_ids(db, ctx.user.id)):
        raise AppError(403, "BATCH_ACCESS_DENIED", "Not assigned to this homework's batch.")
    sub.score = payload.score
    sub.feedback = payload.feedback.strip()
    sub.status = "checked"
    db.commit()
    return ok({"id": sub.id, "status": sub.status, "score": float(sub.score)}, request)


# ---------------------------------------------------------------------------
# Study Materials Publish, Doubts Inbox & Syllabus Tracker
# ---------------------------------------------------------------------------

@router.get("/materials/manage")
def manage_materials(
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "teacher")),
    db: Session = Depends(get_db),
):
    stmt = select(StudyMaterial, Batch).join(Batch, Batch.id == StudyMaterial.batch_id)
    if ctx.role_code == "teacher":
        bids = _teacher_batch_ids(db, ctx.user.id)
        if not bids:
            return ok([], request)
        stmt = stmt.where(StudyMaterial.batch_id.in_(bids))
    rows = db.execute(stmt.order_by(StudyMaterial.published_at.desc())).all()
    return ok(
        [
            {
                "id": m.id,
                "batch_name": b.name,
                "subject_name": m.subject_name,
                "title": m.title,
                "material_type": m.material_type,
                "resource_url": m.resource_url,
            }
            for m, b in rows
        ],
        request,
    )


@router.post("/materials", status_code=201)
def create_material(
    payload: MaterialCreatePayload,
    request: Request,
    background_tasks: BackgroundTasks,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "teacher")),
    db: Session = Depends(get_db),
):
    batch = db.get(Batch, payload.batch_id)
    if not batch:
        raise AppError(404, "BATCH_NOT_FOUND", "Batch not found.")
    if ctx.role_code == "teacher" and batch.id not in _teacher_batch_ids(db, ctx.user.id):
        raise AppError(403, "BATCH_ACCESS_DENIED", "You can only add syllabus topics to assigned batches.")
    if ctx.role_code == "teacher" and batch.id not in _teacher_batch_ids(db, ctx.user.id):
        raise AppError(403, "BATCH_ACCESS_DENIED", "You can only publish materials to assigned batches.")
    parsed_url = urlparse(payload.resource_url.strip())
    if parsed_url.scheme.lower() not in ("http", "https") or not parsed_url.netloc:
        raise AppError(422, "INVALID_URL", "Resource URL must be a valid http or https link.")
    m = StudyMaterial(
        batch_id=batch.id,
        subject_name=payload.subject_name.strip(),
        title=payload.title.strip(),
        description=payload.description.strip(),
        material_type=payload.material_type,
        resource_url=payload.resource_url.strip(),
    )
    db.add(m)
    db.flush()
    dispatch_notifications(
        db,
        title=f"New Study Material: {m.subject_name}",
        body=f"{ctx.user.full_name} uploaded {m.material_type.upper()}: \"{m.title}\" for {batch.name}.",
        category="material",
        severity="info",
        recipients=resolve_batch_student_and_parent_users(db, batch.id),
        sender_id=ctx.user.id,
        sender_name=ctx.user.full_name,
        sender_role=ctx.role_code,
        batch_id=batch.id,
        entity_type="material",
        entity_id=m.id,
        attachment_url=m.resource_url,
        background_tasks=background_tasks,
    )
    db.commit()
    return ok({"id": m.id, "title": m.title, "batch_name": batch.name}, request)


@router.get("/doubts/manage")
def manage_doubts(
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "teacher")),
    db: Session = Depends(get_db),
):
    stmt = select(StudentDoubt, Student).join(Student, Student.id == StudentDoubt.student_id)
    if ctx.role_code == "teacher":
        bids = _teacher_batch_ids(db, ctx.user.id)
        if not bids:
            return ok([], request)
        stmt = stmt.where(Student.batch_id.in_(bids))
    rows = db.execute(stmt.order_by(StudentDoubt.status.desc(), StudentDoubt.created_at.desc())).all()
    return ok(
        [
            {
                "id": d.id,
                "student_name": st.full_name,
                "subject_name": d.subject_name,
                "question": d.question,
                "attachment_url": d.attachment_url,
                "answer": d.answer,
                "answer_attachment_url": d.answer_attachment_url,
                "answered_by_name": d.answered_by_name,
                "status": d.status,
                "created_at": d.created_at.isoformat().replace("+00:00", "Z"),
            }
            for d, st in rows
        ],
        request,
    )


@router.patch("/doubts/{doubt_id}/answer")
def answer_doubt(
    doubt_id: str,
    payload: DoubtAnswerPayload,
    request: Request,
    background_tasks: BackgroundTasks,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "teacher")),
    db: Session = Depends(get_db),
):
    d = db.get(StudentDoubt, doubt_id)
    if not d:
        raise AppError(404, "DOUBT_NOT_FOUND", "Doubt not found.")
    st = db.get(Student, d.student_id)
    if ctx.role_code == "teacher":
        if not st or not st.batch_id or st.batch_id not in _teacher_batch_ids(db, ctx.user.id):
            raise AppError(403, "BATCH_ACCESS_DENIED", "You can only answer doubts from students in your assigned batches.")
    d.answer = payload.answer.strip()
    if payload.answer_attachment_url is not None:
        clean_ans_url = payload.answer_attachment_url.strip()
        if clean_ans_url:
            parsed_ans = urlparse(clean_ans_url)
            if parsed_ans.scheme.lower() not in ("http", "https") or not parsed_ans.netloc:
                raise AppError(422, "INVALID_URL", "Attachment URL must be a valid http or https link.")
            d.answer_attachment_url = clean_ans_url
        else:
            d.answer_attachment_url = None
    d.answered_by_name = ctx.user.full_name
    d.status = "answered"

    if st and st.user_id:
        dispatch_notifications(
            db,
            title=f"Doubt Answered ({d.subject_name})",
            body=f"{ctx.user.full_name} replied to your question: {d.question[:80]}",
            category="doubt_answered",
            severity="success",
            recipients=[(st.user_id, "student", st.id)],
            sender_id=ctx.user.id,
            sender_name=ctx.user.full_name,
            sender_role=ctx.role_code,
            batch_id=st.batch_id,
            entity_type="student_doubt",
            entity_id=d.id,
            background_tasks=background_tasks,
        )
    db.commit()
    return ok({"id": d.id, "status": d.status, "answer": d.answer}, request)


@router.get("/syllabus")
def list_syllabus(
    request: Request,
    batch_id: str | None = Query(default=None),
    ctx: AuthContext = Depends(require_roles("owner", "admin", "teacher")),
    db: Session = Depends(get_db),
):
    stmt = select(SyllabusTopic, Batch).join(Batch, Batch.id == SyllabusTopic.batch_id)
    if ctx.role_code == "teacher":
        bids = _teacher_batch_ids(db, ctx.user.id)
        if not bids:
            return ok([], request)
        stmt = stmt.where(SyllabusTopic.batch_id.in_(bids))
    if batch_id and batch_id != "all":
        stmt = stmt.where(SyllabusTopic.batch_id == batch_id)
    rows = db.execute(stmt.order_by(SyllabusTopic.is_completed.asc(), SyllabusTopic.subject_name.asc())).all()
    return ok(
        [
            {
                "id": t.id,
                "batch_id": b.id,
                "batch_name": b.name,
                "subject_name": t.subject_name,
                "title": t.title,
                "is_completed": t.is_completed,
            }
            for t, b in rows
        ],
        request,
    )


@router.post("/syllabus", status_code=201)
def create_syllabus_topic(
    payload: SyllabusCreatePayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "teacher")),
    db: Session = Depends(get_db),
):
    batch = db.get(Batch, payload.batch_id)
    if not batch:
        raise AppError(404, "BATCH_NOT_FOUND", "Batch not found.")
    if ctx.role_code == "teacher" and batch.id not in _teacher_batch_ids(db, ctx.user.id):
        raise AppError(403, "BATCH_ACCESS_DENIED", "You can only add syllabus topics to assigned batches.")
    t = SyllabusTopic(batch_id=batch.id, subject_name=payload.subject_name.strip(), title=payload.title.strip(), is_completed=False)
    db.add(t)
    db.commit()
    return ok({"id": t.id, "title": t.title, "is_completed": t.is_completed}, request)


@router.patch("/syllabus/{topic_id}/toggle")
def toggle_syllabus_topic(
    topic_id: str,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "teacher")),
    db: Session = Depends(get_db),
):
    t = db.get(SyllabusTopic, topic_id)
    if not t:
        raise AppError(404, "TOPIC_NOT_FOUND", "Syllabus topic not found.")
    if ctx.role_code == "teacher" and t.batch_id not in _teacher_batch_ids(db, ctx.user.id):
        raise AppError(403, "BATCH_ACCESS_DENIED", "Not assigned to this syllabus batch.")
    t.is_completed = not t.is_completed
    t.completed_at = datetime.now(UTC) if t.is_completed else None
    db.commit()
    return ok({"id": t.id, "is_completed": t.is_completed}, request)


# ---------------------------------------------------------------------------
# Audit Logs (Admin)
# ---------------------------------------------------------------------------

@router.get("/audit-logs")
def list_audit_logs(
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(40)).all()
    return ok(
        [
            {
                "id": a.id,
                "actor_role": a.actor_role or "system",
                "action": a.action,
                "entity_type": a.entity_type,
                "entity_id": a.entity_id,
                "created_at": a.created_at.isoformat().replace("+00:00", "Z"),
            }
            for a in rows
        ],
        request,
    )


# ---------------------------------------------------------------------------
# Timed Practice Quizzes / MCQ Builder (Teacher / Admin)
# ---------------------------------------------------------------------------

class QuizQuestionInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    question_text: str = Field(min_length=3, max_length=1000)
    options: list[str] = Field(min_length=2, max_length=6)
    correct_index: int = Field(ge=0, le=5)
    explanation: str = Field(default="", max_length=1000)


class QuizCreatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    batch_id: str
    subject_name: str = Field(min_length=2, max_length=80)
    title: str = Field(min_length=3, max_length=180)
    duration_minutes: int = Field(default=15, ge=1, le=180)
    questions: list[QuizQuestionInput] = Field(min_length=1, max_length=50)


@router.get("/staff/quizzes/manage")
def manage_quizzes(
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "teacher")),
    db: Session = Depends(get_db),
):
    stmt = (
        select(PracticeQuiz, Batch)
        .join(Batch, Batch.id == PracticeQuiz.batch_id)
        .order_by(PracticeQuiz.created_at.desc())
    )
    if ctx.role_code == "teacher":
        bids = _teacher_batch_ids(db, ctx.user.id)
        if not bids:
            return ok([], request)
        stmt = stmt.where(PracticeQuiz.batch_id.in_(bids))

    rows = db.execute(stmt.limit(40)).all()
    q_counts = dict(
        db.execute(select(QuizQuestion.quiz_id, func.count(QuizQuestion.id)).group_by(QuizQuestion.quiz_id)).all()
    )
    a_counts = dict(
        db.execute(select(QuizAttempt.quiz_id, func.count(QuizAttempt.id)).group_by(QuizAttempt.quiz_id)).all()
    )
    return ok(
        [
            {
                "id": q.id,
                "batch_id": q.batch_id,
                "batch_name": b.name,
                "subject_name": q.subject_name,
                "title": q.title,
                "duration_minutes": q.duration_minutes,
                "question_count": int(q_counts.get(q.id, 0)),
                "attempt_count": int(a_counts.get(q.id, 0)),
                "created_at": q.created_at.isoformat().replace("+00:00", "Z"),
            }
            for q, b in rows
        ],
        request,
    )


@router.post("/staff/quizzes", status_code=201)
def create_quiz(
    payload: QuizCreatePayload,
    request: Request,
    background_tasks: BackgroundTasks,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "teacher")),
    db: Session = Depends(get_db),
):
    batch = db.get(Batch, payload.batch_id)
    if not batch:
        raise AppError(404, "BATCH_NOT_FOUND", "Batch not found.")
    if ctx.role_code == "teacher" and batch.id not in _teacher_batch_ids(db, ctx.user.id):
        raise AppError(403, "BATCH_ACCESS_DENIED", "You can only create quizzes for your assigned batches.")

    for idx, q_in in enumerate(payload.questions):
        cleaned_opts = [opt.strip() for opt in q_in.options if opt.strip()]
        if len(cleaned_opts) < 2:
            raise AppError(422, "INVALID_OPTIONS", f"Question {idx + 1} needs at least 2 options.")
        if q_in.correct_index >= len(cleaned_opts):
            raise AppError(422, "INVALID_CORRECT_INDEX", f"Question {idx + 1} correct option index is out of range.")

    quiz = PracticeQuiz(
        batch_id=batch.id,
        subject_name=payload.subject_name.strip(),
        title=payload.title.strip(),
        duration_minutes=payload.duration_minutes,
        is_published=True,
    )
    db.add(quiz)
    db.flush()

    for q_in in payload.questions:
        cleaned_opts = [opt.strip() for opt in q_in.options if opt.strip()]
        db.add(
            QuizQuestion(
                quiz_id=quiz.id,
                question_text=q_in.question_text.strip(),
                options_json=cleaned_opts,
                correct_index=q_in.correct_index,
                explanation=q_in.explanation.strip(),
            )
        )

    dispatch_notifications(
        db,
        title=f"New Timed MCQ Test: {quiz.subject_name}",
        body=f"{ctx.user.full_name} published \"{quiz.title}\" ({quiz.duration_minutes} min, {len(payload.questions)} Qs) for {batch.name}.",
        category="quiz",
        severity="info",
        recipients=resolve_batch_student_and_parent_users(db, batch.id),
        sender_id=ctx.user.id,
        sender_name=ctx.user.full_name,
        sender_role=ctx.role_code,
        batch_id=batch.id,
        entity_type="quiz",
        entity_id=quiz.id,
        background_tasks=background_tasks,
    )
    write_audit(db, action="quiz.created", entity_type="practice_quiz", entity_id=quiz.id, actor=ctx.user, actor_role=ctx.role_code, request=request)
    db.commit()
    return ok(
        {
            "id": quiz.id,
            "title": quiz.title,
            "batch_name": batch.name,
            "duration_minutes": quiz.duration_minutes,
            "question_count": len(payload.questions),
        },
        request,
    )
