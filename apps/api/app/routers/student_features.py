from __future__ import annotations

from datetime import UTC, datetime
from urllib.parse import urlparse

from fastapi import APIRouter, BackgroundTasks, Depends, Query, Request
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.cache import rate_limit
from app.core.database import get_db
from app.core.deps import AuthContext, get_auth_context, get_linked_children, require_roles, write_audit
from app.core.exceptions import AppError
from app.core.responses import ok
from app.models import (
    Batch,
    Exam,
    ExamResult,
    FacultyRating,
    Flashcard,
    HomeworkAssignment,
    HomeworkSubmission,
    InstituteReview,
    PracticeQuiz,
    QuizAttempt,
    QuizQuestion,
    ReferralCoupon,
    Student,
    StudentAttendance,
    StudentDoubt,
    StudyMaterial,
    SyllabusTopic,
)
from app.routers.student_parent import _assert_student_or_parent_access
from app.services.notifications import dispatch_notifications, resolve_batch_teacher_users

router = APIRouter(prefix="/api/v1", tags=["Student Learning Features"])


class HomeworkSubmitPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    text_answer: str = Field(min_length=3, max_length=3000)


class QuizAttemptPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    answers: dict[str, int]  # question_id -> selected option index


class DoubtCreatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    subject_name: str = Field(min_length=2, max_length=80)
    question: str = Field(min_length=5, max_length=1500)
    attachment_url: str | None = Field(default=None, max_length=500)


# ---------------------------------------------------------------------------
# Homework
# ---------------------------------------------------------------------------

@router.get("/homework/student/{student_id}")
def list_student_homework(
    student_id: str,
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    student = _assert_student_or_parent_access(db, ctx, student_id)
    if not student.batch_id:
        return ok([], request)

    assignments = db.scalars(
        select(HomeworkAssignment)
        .where(HomeworkAssignment.batch_id == student.batch_id, HomeworkAssignment.status == "published")
        .order_by(HomeworkAssignment.due_date.asc())
    ).all()

    subs = db.scalars(
        select(HomeworkSubmission).where(HomeworkSubmission.student_id == student.id)
    ).all()
    sub_map = {s.homework_id: s for s in subs}

    return ok(
        [
            {
                "id": hw.id,
                "subject_name": hw.subject_name,
                "title": hw.title,
                "due_date": hw.due_date.isoformat(),
                "submission_status": sub_map[hw.id].status if hw.id in sub_map else "pending",
                "text_answer": sub_map[hw.id].text_answer if hw.id in sub_map else None,
                "score": float(sub_map[hw.id].score) if hw.id in sub_map and sub_map[hw.id].score is not None else None,
                "feedback": sub_map[hw.id].feedback if hw.id in sub_map else None,
            }
            for hw in assignments
        ],
        request,
    )


@router.post("/homework/{homework_id}/submit", status_code=201)
def submit_homework(
    homework_id: str,
    payload: HomeworkSubmitPayload,
    request: Request,
    background_tasks: BackgroundTasks,
    ctx: AuthContext = Depends(require_roles("student")),
    db: Session = Depends(get_db),
):
    student = db.scalar(select(Student).where(Student.user_id == ctx.user.id))
    if not student:
        raise AppError(404, "STUDENT_PROFILE_MISSING", "Student profile not found.")

    hw = db.get(HomeworkAssignment, homework_id)
    if not hw or hw.batch_id != student.batch_id:
        raise AppError(404, "HOMEWORK_NOT_FOUND", "Homework assignment not found for your batch.")

    existing = db.scalar(
        select(HomeworkSubmission).where(
            HomeworkSubmission.homework_id == hw.id,
            HomeworkSubmission.student_id == student.id,
        )
    )
    now = datetime.now(UTC)
    if existing:
        existing.text_answer = payload.text_answer.strip()
        existing.submitted_at = now
        existing.status = "submitted"
        sub = existing
    else:
        sub = HomeworkSubmission(
            homework_id=hw.id,
            student_id=student.id,
            text_answer=payload.text_answer.strip(),
            submitted_at=now,
            status="submitted",
        )
        db.add(sub)

    write_audit(db, action="homework.submitted", entity_type="homework_assignment", entity_id=hw.id, actor=ctx.user, actor_role=ctx.role_code, request=request)
    dispatch_notifications(
        db,
        title=f"Homework Submitted: {hw.subject_name}",
        body=f"{student.full_name} submitted \"{hw.title}\".",
        category="assignment_submission",
        severity="info",
        recipients=resolve_batch_teacher_users(db, student.batch_id),
        sender_id=ctx.user.id,
        sender_name=student.full_name,
        sender_role="student",
        batch_id=student.batch_id,
        entity_type="homework",
        entity_id=hw.id,
        background_tasks=background_tasks,
    )
    db.commit()
    return ok({"homework_id": hw.id, "submission_status": sub.status, "text_answer": sub.text_answer}, request)


# ---------------------------------------------------------------------------
# Study Materials
# ---------------------------------------------------------------------------

@router.get("/materials/student/{student_id}")
def list_student_materials(
    student_id: str,
    request: Request,
    subject: str | None = Query(default=None),
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    student = _assert_student_or_parent_access(db, ctx, student_id)
    if not student.batch_id:
        return ok([], request)

    stmt = select(StudyMaterial).where(StudyMaterial.batch_id == student.batch_id)
    if subject and subject != "all":
        stmt = stmt.where(func.lower(StudyMaterial.subject_name) == subject.strip().lower())

    rows = db.scalars(stmt.order_by(StudyMaterial.published_at.desc())).all()
    return ok(
        [
            {
                "id": m.id,
                "subject_name": m.subject_name,
                "title": m.title,
                "description": m.description,
                "material_type": m.material_type,
                "resource_url": m.resource_url,
                "published_at": m.published_at.isoformat().replace("+00:00", "Z"),
            }
            for m in rows
        ],
        request,
    )


# ---------------------------------------------------------------------------
# Practice MCQ Quizzes
# ---------------------------------------------------------------------------

@router.get("/quizzes/student/{student_id}")
def list_student_quizzes(
    student_id: str,
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    student = _assert_student_or_parent_access(db, ctx, student_id)
    if not student.batch_id:
        return ok([], request)

    quizzes = db.scalars(
        select(PracticeQuiz)
        .where(PracticeQuiz.batch_id == student.batch_id, PracticeQuiz.is_published.is_(True))
        .order_by(PracticeQuiz.created_at.desc())
    ).all()

    items = []
    for q in quizzes:
        q_count = db.scalar(select(func.count(QuizQuestion.id)).where(QuizQuestion.quiz_id == q.id)) or 0
        attempts = db.scalars(
            select(QuizAttempt)
            .where(QuizAttempt.quiz_id == q.id, QuizAttempt.student_id == student.id)
            .order_by(QuizAttempt.score.desc())
        ).all()
        items.append(
            {
                "id": q.id,
                "subject_name": q.subject_name,
                "title": q.title,
                "duration_minutes": q.duration_minutes,
                "question_count": int(q_count),
                "attempts_count": len(attempts),
                "best_score": attempts[0].score if attempts else None,
            }
        )
    return ok(items, request)


@router.get("/quizzes/{quiz_id}")
def get_quiz_questions(
    quiz_id: str,
    request: Request,
    ctx: AuthContext = Depends(require_roles("student", "teacher", "admin", "owner")),
    db: Session = Depends(get_db),
):
    quiz = db.get(PracticeQuiz, quiz_id)
    if not quiz:
        raise AppError(404, "QUIZ_NOT_FOUND", "Quiz not found.")
    if ctx.role_code == "student":
        st = db.scalar(select(Student).where(Student.user_id == ctx.user.id))
        if not st or st.batch_id != quiz.batch_id:
            raise AppError(403, "PERMISSION_DENIED", "Quiz is not assigned to your batch.")
    elif ctx.role_code == "parent":
        child_ids = [c["id"] for c in get_linked_children(db, ctx.user.id)]
        if not child_ids or not db.scalar(
            select(Student.id).where(Student.id.in_(child_ids), Student.batch_id == quiz.batch_id)
        ):
            raise AppError(403, "CHILD_ACCESS_DENIED", "Quiz is not assigned to your linked children's batch.")
    if ctx.role_code == "student":
        st = db.scalar(select(Student).where(Student.user_id == ctx.user.id))
        if not st or st.batch_id != quiz.batch_id:
            raise AppError(403, "PERMISSION_DENIED", "Quiz is not assigned to your batch.")

    questions = db.scalars(select(QuizQuestion).where(QuizQuestion.quiz_id == quiz.id)).all()
    return ok(
        {
            "id": quiz.id,
            "subject_name": quiz.subject_name,
            "title": quiz.title,
            "duration_minutes": quiz.duration_minutes,
            # Never expose correct_index before submission!
            "questions": [
                {
                    "id": qq.id,
                    "question_text": qq.question_text,
                    "options": qq.options_json,
                }
                for qq in questions
            ],
        },
        request,
    )


@router.post("/quizzes/{quiz_id}/attempt")
def submit_quiz_attempt(
    quiz_id: str,
    payload: QuizAttemptPayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("student")),
    db: Session = Depends(get_db),
):
    student = db.scalar(select(Student).where(Student.user_id == ctx.user.id))
    if not student:
        raise AppError(404, "STUDENT_PROFILE_MISSING", "Student profile not found.")
    quiz = db.get(PracticeQuiz, quiz_id)
    if not quiz or quiz.batch_id != student.batch_id:
        raise AppError(404, "QUIZ_NOT_FOUND", "Quiz not found for your batch.")

    questions = db.scalars(select(QuizQuestion).where(QuizQuestion.quiz_id == quiz.id)).all()
    if not questions:
        raise AppError(400, "QUIZ_EMPTY", "Quiz has no questions.")

    score = 0
    review = []
    for qq in questions:
        selected = payload.answers.get(qq.id, -1)
        is_correct = selected == qq.correct_index
        if is_correct:
            score += 1
        review.append(
            {
                "question_id": qq.id,
                "question_text": qq.question_text,
                "selected_index": selected,
                "correct_index": qq.correct_index,
                "is_correct": is_correct,
                "explanation": qq.explanation,
            }
        )

    attempt = QuizAttempt(
        quiz_id=quiz.id,
        student_id=student.id,
        score=score,
        total_questions=len(questions),
    )
    db.add(attempt)
    db.commit()

    all_attempts = db.scalars(
        select(QuizAttempt).where(QuizAttempt.quiz_id == quiz.id).order_by(QuizAttempt.score.desc(), QuizAttempt.submitted_at.asc())
    ).all()
    best_by_student: dict[str, int] = {}
    for att in all_attempts:
        if att.student_id not in best_by_student or att.score > best_by_student[att.student_id]:
            best_by_student[att.student_id] = att.score
    sorted_scores = sorted(best_by_student.values(), reverse=True)
    my_best = best_by_student.get(student.id, score)
    rank = sorted_scores.index(my_best) + 1 if my_best in sorted_scores else 1

    return ok(
        {
            "attempt_id": attempt.id,
            "score": score,
            "total_questions": len(questions),
            "accuracy_pct": round((score / len(questions)) * 100, 1),
            "rank": rank,
            "total_participants": len(sorted_scores),
            "review": review,
        },
        request,
    )


@router.get("/quizzes/{quiz_id}/leaderboard")
def get_quiz_leaderboard(
    quiz_id: str,
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    quiz = db.get(PracticeQuiz, quiz_id)
    if not quiz:
        raise AppError(404, "QUIZ_NOT_FOUND", "Quiz not found.")
    if ctx.role_code == "student":
        st = db.scalar(select(Student).where(Student.user_id == ctx.user.id))
        if not st or st.batch_id != quiz.batch_id:
            raise AppError(403, "PERMISSION_DENIED", "Quiz is not assigned to your batch.")
    elif ctx.role_code == "parent":
        child_ids = [c["id"] for c in get_linked_children(db, ctx.user.id)]
        if not child_ids or not db.scalar(
            select(Student.id).where(Student.id.in_(child_ids), Student.batch_id == quiz.batch_id)
        ):
            raise AppError(403, "CHILD_ACCESS_DENIED", "Quiz is not assigned to your linked children's batch.")
    rows = db.execute(
        select(QuizAttempt, Student)
        .join(Student, Student.id == QuizAttempt.student_id)
        .where(QuizAttempt.quiz_id == quiz.id)
        .order_by(QuizAttempt.score.desc(), QuizAttempt.submitted_at.asc())
    ).all()
    seen: set[str] = set()
    leaders = []
    for att, st in rows:
        if st.id in seen:
            continue
        seen.add(st.id)
        leaders.append(
            {
                "rank": len(leaders) + 1,
                "student_id": st.id,
                "student_name": st.full_name,
                "score": att.score,
                "total_questions": att.total_questions,
                "accuracy_pct": round((att.score / max(att.total_questions, 1)) * 100, 1),
            }
        )
        if len(leaders) >= 10:
            break
    return ok(leaders, request)


# ---------------------------------------------------------------------------
# Student Doubts (Ask Teacher)
# ---------------------------------------------------------------------------

@router.get("/doubts/student/{student_id}")
def list_student_doubts(
    student_id: str,
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    student = _assert_student_or_parent_access(db, ctx, student_id)
    rows = db.scalars(
        select(StudentDoubt)
        .where(StudentDoubt.student_id == student.id)
        .order_by(StudentDoubt.created_at.desc())
    ).all()
    return ok(
        [
            {
                "id": d.id,
                "subject_name": d.subject_name,
                "question": d.question,
                "attachment_url": d.attachment_url,
                "answer": d.answer,
                "answer_attachment_url": d.answer_attachment_url,
                "answered_by_name": d.answered_by_name,
                "status": d.status,
                "created_at": d.created_at.isoformat().replace("+00:00", "Z"),
            }
            for d in rows
        ],
        request,
    )


@router.post("/doubts", status_code=201)
def create_doubt(
    payload: DoubtCreatePayload,
    request: Request,
    background_tasks: BackgroundTasks,
    ctx: AuthContext = Depends(require_roles("student")),
    db: Session = Depends(get_db),
):
    student = db.scalar(select(Student).where(Student.user_id == ctx.user.id))
    if not student:
        raise AppError(404, "STUDENT_PROFILE_MISSING", "Student profile not found.")
    clean_att_url: str | None = None
    if payload.attachment_url and payload.attachment_url.strip():
        clean_att_url = payload.attachment_url.strip()
        parsed_att = urlparse(clean_att_url)
        if parsed_att.scheme.lower() not in ("http", "https") or not parsed_att.netloc:
            raise AppError(422, "INVALID_URL", "Attachment URL must be a valid http or https link.")
    d = StudentDoubt(
        student_id=student.id,
        subject_name=payload.subject_name.strip(),
        question=payload.question.strip(),
        attachment_url=clean_att_url,
        status="open",
    )
    db.add(d)
    db.flush()
    dispatch_notifications(
        db,
        title=f"New Student Doubt: {d.subject_name}",
        body=f"{student.full_name}: {d.question[:100]}",
        category="student_doubt",
        severity="info",
        recipients=resolve_batch_teacher_users(db, student.batch_id),
        sender_id=ctx.user.id,
        sender_name=student.full_name,
        sender_role="student",
        batch_id=student.batch_id,
        entity_type="student_doubt",
        entity_id=d.id,
        background_tasks=background_tasks,
    )
    db.commit()
    return ok(
        {
            "id": d.id,
            "subject_name": d.subject_name,
            "question": d.question,
            "attachment_url": d.attachment_url,
            "answer": None,
            "answer_attachment_url": None,
            "answered_by_name": None,
            "status": d.status,
            "created_at": d.created_at.isoformat().replace("+00:00", "Z"),
        },
        request,
    )


class AiAssistantMessageItem(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: str = Field(pattern="^(user|assistant)$")
    content: str = Field(min_length=1, max_length=3000)


class AiAssistantChatPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    message: str = Field(min_length=1, max_length=2000)
    history: list[AiAssistantMessageItem] = Field(default_factory=list, max_length=12)


@router.post("/student/ai-assistant/chat")
def student_ai_assistant_chat(
    payload: AiAssistantChatPayload,
    request: Request,
    _: None = Depends(rate_limit("ai_student", 20, 300)),
    ctx: AuthContext = Depends(require_roles("student")),
    db: Session = Depends(get_db),
):
    from app.services.ai_assistant import generate_ai_reply

    student = db.scalar(select(Student).where(Student.user_id == ctx.user.id))
    if not student or student.status != "active":
        raise AppError(403, "ADMISSION_REQUIRED", "Join a batch and get Admin approval to use Ashwin AI Assistant.")

    result = generate_ai_reply(
        db,
        student,
        payload.message,
        history=[{"role": h.role, "content": h.content} for h in payload.history],
    )
    return ok(result, request)


@router.get("/student/referral")
def get_student_referral(
    request: Request,
    ctx: AuthContext = Depends(require_roles("student")),
    db: Session = Depends(get_db),
):
    student = db.scalar(select(Student).where(Student.user_id == ctx.user.id))
    if not student:
        raise AppError(403, "ADMISSION_REQUIRED", "Join a batch to unlock your referral code.")
    coupon = db.scalar(select(ReferralCoupon).where(ReferralCoupon.referrer_student_id == student.id))
    if not coupon:
        suffix = "".join(ch for ch in student.admission_number.upper() if ch.isalnum())[-6:] or student.id[:6].upper()
        code = f"ASH{suffix}"
        if db.scalar(select(ReferralCoupon).where(ReferralCoupon.code == code)):
            code = f"ASH{student.id[:6].upper()}"
        coupon = ReferralCoupon(
            code=code,
            discount_percent=10,
            max_discount_paise=100000,
            referrer_student_id=student.id,
            is_active=True,
        )
        db.add(coupon)
        db.commit()
        db.refresh(coupon)
    return ok(
        {
            "code": coupon.code,
            "discount_percent": coupon.discount_percent,
            "max_discount_paise": coupon.max_discount_paise,
            "used_count": coupon.used_count,
            "is_active": coupon.is_active,
        },
        request,
    )


@router.get("/syllabus/student/{student_id}")
def list_student_syllabus(
    student_id: str,
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    student = _assert_student_or_parent_access(db, ctx, student_id)
    if not student.batch_id:
        return ok([], request)
    topics = db.scalars(
        select(SyllabusTopic)
        .where(SyllabusTopic.batch_id == student.batch_id)
        .order_by(SyllabusTopic.subject_name.asc(), SyllabusTopic.id.asc())
    ).all()
    by_subject: dict[str, dict] = {}
    for tp in topics:
        entry = by_subject.setdefault(
            tp.subject_name,
            {"subject_name": tp.subject_name, "completed": 0, "total": 0, "topics": []},
        )
        entry["total"] += 1
        if tp.is_completed:
            entry["completed"] += 1
        entry["topics"].append({"id": tp.id, "title": tp.title, "is_completed": tp.is_completed})

    result = []
    for entry in by_subject.values():
        pct = round((entry["completed"] / entry["total"]) * 100, 1) if entry["total"] > 0 else 0.0
        result.append({**entry, "pct": pct})
    return ok(result, request)


@router.get("/student/achievements/{student_id}")
def get_student_achievements(
    student_id: str,
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    student = _assert_student_or_parent_access(db, ctx, student_id)
    att_rows = db.scalars(
        select(StudentAttendance)
        .where(StudentAttendance.student_id == student.id)
        .order_by(StudentAttendance.attendance_date.desc())
        .limit(30)
    ).all()
    streak = 0
    for row in att_rows:
        if row.status in ("present", "late"):
            streak += 1
        else:
            break

    hw_done = (
        db.scalar(
            select(func.count(HomeworkSubmission.id)).where(HomeworkSubmission.student_id == student.id)
        )
        or 0
    )
    quizzes_done = (
        db.scalar(
            select(func.count(QuizAttempt.id)).where(QuizAttempt.student_id == student.id)
        )
        or 0
    )
    badges = []
    if streak >= 3:
        badges.append({"id": "streak", "title": f"{streak}-Day Streak", "desc": "Consistent class attendance"})
    if hw_done >= 1:
        badges.append({"id": "hw", "title": "Homework Champ", "desc": f"{hw_done} assignment(s) submitted"})
    if quizzes_done >= 1:
        badges.append({"id": "quiz", "title": "Quiz Explorer", "desc": f"{quizzes_done} mock test(s) attempted"})

    return ok(
        {
            "attendance_streak": streak,
            "homework_done": int(hw_done),
            "quizzes_done": int(quizzes_done),
            "badges": badges,
        },
        request,
    )


class FlashcardCreatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    batch_id: str
    subject_name: str = Field(min_length=2, max_length=80)
    front_text: str = Field(min_length=2, max_length=600)
    back_text: str = Field(min_length=2, max_length=1200)


class ReviewCreatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    rating: int = Field(ge=1, le=5)
    comment: str = Field(min_length=5, max_length=600)
    class_label: str | None = Field(default=None, max_length=80)


@router.get("/flashcards/student/{student_id}")
def list_student_flashcards(
    student_id: str,
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    student = _assert_student_or_parent_access(db, ctx, student_id)
    if not student.batch_id:
        return ok([], request)
    rows = db.scalars(
        select(Flashcard).where(Flashcard.batch_id == student.batch_id).order_by(Flashcard.created_at.desc())
    ).all()
    return ok(
        [
            {
                "id": fc.id,
                "subject_name": fc.subject_name,
                "front_text": fc.front_text,
                "back_text": fc.back_text,
            }
            for fc in rows
        ],
        request,
    )


@router.post("/flashcards", status_code=201)
def create_flashcard(
    payload: FlashcardCreatePayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "teacher")),
    db: Session = Depends(get_db),
):
    batch = db.get(Batch, payload.batch_id)
    if not batch:
        raise AppError(404, "BATCH_NOT_FOUND", "Batch not found.")
    if ctx.role_code == "teacher":
        from app.routers.staff_advanced import _teacher_batch_ids

        if batch.id not in _teacher_batch_ids(db, ctx.user.id):
            raise AppError(403, "BATCH_ACCESS_DENIED", "You can only create flashcards for assigned batches.")
    fc = Flashcard(
        batch_id=batch.id,
        subject_name=payload.subject_name.strip(),
        front_text=payload.front_text.strip(),
        back_text=payload.back_text.strip(),
    )
    db.add(fc)
    db.commit()
    return ok({"id": fc.id}, request)


@router.get("/student/report-card/{student_id}")
def get_student_report_card(
    student_id: str,
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    student = _assert_student_or_parent_access(db, ctx, student_id)
    batch = db.get(Batch, student.batch_id) if student.batch_id else None
    rows = db.execute(
        select(ExamResult, Exam)
        .join(Exam, Exam.id == ExamResult.exam_id)
        .where(ExamResult.student_id == student.id, Exam.status == "published")
        .order_by(Exam.exam_date.desc())
    ).all()

    total_obtained = 0.0
    total_max = 0.0
    subjects = []
    for res, ex in rows:
        obt = 0.0 if res.is_absent or res.marks_obtained is None else float(res.marks_obtained)
        mx = float(ex.max_marks)
        total_obtained += obt
        total_max += mx
        pct = round((obt / mx) * 100, 1) if mx > 0 else 0.0
        subjects.append(
            {
                "exam_title": ex.title,
                "subject_name": ex.subject_name,
                "exam_date": ex.exam_date.isoformat(),
                "marks_obtained": obt,
                "max_marks": mx,
                "is_absent": res.is_absent,
                "percentage": pct,
            }
        )

    overall_pct = round((total_obtained / total_max) * 100, 1) if total_max > 0 else 0.0
    grade = (
        "A+" if overall_pct >= 90
        else "A" if overall_pct >= 80
        else "B+" if overall_pct >= 70
        else "B" if overall_pct >= 60
        else "C" if overall_pct >= 45
        else "Needs Focus"
    )
    return ok(
        {
            "student_id": student.id,
            "student_name": student.full_name,
            "admission_number": student.admission_number,
            "grade_name": student.grade_name,
            "batch_name": batch.name if batch else "Unassigned",
            "total_obtained": round(total_obtained, 1),
            "total_max": round(total_max, 1),
            "overall_pct": overall_pct,
            "grade": grade,
            "subjects": subjects,
        },
        request,
    )


@router.post("/reviews", status_code=201)
def submit_institute_review(
    payload: ReviewCreatePayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("student", "parent")),
    db: Session = Depends(get_db),
):
    student = db.scalar(select(Student).where(Student.user_id == ctx.user.id))
    label = (payload.class_label or (student.grade_name if student else ctx.role_code.title())).strip()
    rev = InstituteReview(
        user_id=ctx.user.id,
        author_name=ctx.user.full_name,
        author_role=ctx.role_code,
        class_label=label,
        rating=payload.rating,
        comment=payload.comment.strip(),
        is_published=True,
    )
    db.add(rev)
    db.commit()
    return ok(
        {
            "id": rev.id,
            "name": rev.author_name,
            "rating": rev.rating,
            "quote": rev.comment,
            "published": True,
        },
        request,
    )


class FacultyRatingPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    teacher_name: str = Field(min_length=2, max_length=150)
    subject_name: str = Field(min_length=2, max_length=80)
    rating: int = Field(ge=1, le=5)
    feedback: str = Field(default="", max_length=500)


@router.get("/student/admit-card/{student_id}")
def get_student_admit_card(
    student_id: str,
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    student = _assert_student_or_parent_access(db, ctx, student_id)
    batch = db.get(Batch, student.batch_id) if student.batch_id else None
    exams = (
        db.scalars(
            select(Exam)
            .where(Exam.batch_id == student.batch_id, Exam.exam_date >= datetime.now(UTC).date())
            .order_by(Exam.exam_date.asc())
        ).all()
        if student.batch_id
        else []
    )
    return ok(
        {
            "student_id": student.id,
            "student_name": student.full_name,
            "admission_number": student.admission_number,
            "roll_number": f"ROLL-{student.admission_number}",
            "grade_name": student.grade_name,
            "batch_name": batch.name if batch else "Unassigned",
            "exam_center": "Ashwin Coaching Center — Main Campus",
            "exams": [
                {
                    "id": ex.id,
                    "title": ex.title,
                    "subject_name": ex.subject_name,
                    "exam_date": ex.exam_date.isoformat(),
                    "max_marks": float(ex.max_marks),
                    "room_name": "Hall A",
                }
                for ex in exams
            ],
        },
        request,
    )


@router.post("/student/faculty-ratings", status_code=201)
def submit_faculty_rating(
    payload: FacultyRatingPayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("student")),
    db: Session = Depends(get_db),
):
    fr = FacultyRating(
        student_user_id=ctx.user.id,
        teacher_name=payload.teacher_name.strip(),
        subject_name=payload.subject_name.strip(),
        rating=payload.rating,
        feedback=payload.feedback.strip(),
    )
    db.add(fr)
    db.commit()
    return ok({"id": fr.id, "submitted": True}, request)


@router.get("/exams/toppers")
def get_exam_toppers(
    request: Request,
    batch_id: str | None = Query(default=None),
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    target_batch_id = batch_id
    if ctx.role_code == "student":
        st = db.scalar(select(Student).where(Student.user_id == ctx.user.id))
        if not st or not st.batch_id:
            return ok(None, request)
        target_batch_id = st.batch_id
    elif ctx.role_code == "parent":
        children = get_linked_children(db, ctx.user.id)
        if not children:
            return ok(None, request)
        target_batch_id = next((c.batch_id for c in children if c.batch_id), None)
        if not target_batch_id:
            return ok(None, request)

    exam_stmt = select(Exam, Batch).join(Batch, Batch.id == Exam.batch_id).where(Exam.status == "published").order_by(Exam.exam_date.desc())
    if target_batch_id:
        exam_stmt = exam_stmt.where(Exam.batch_id == target_batch_id)
    row = db.execute(exam_stmt.limit(1)).first()
    if not row:
        return ok(None, request)
    exam, batch = row

    results = db.execute(
        select(ExamResult, Student)
        .join(Student, Student.id == ExamResult.student_id)
        .where(
            ExamResult.exam_id == exam.id,
            ExamResult.is_absent.is_(False),
            ExamResult.marks_obtained.is_not(None),
        )
        .order_by(ExamResult.marks_obtained.desc())
        .limit(3)
    ).all()
    if not results:
        return ok(None, request)

    max_m = float(exam.max_marks) if exam.max_marks else 100.0
    return ok(
        {
            "exam_id": exam.id,
            "exam_title": exam.title,
            "subject_name": exam.subject_name,
            "batch_name": batch.name,
            "max_marks": max_m,
            "toppers": [
                {
                    "rank": idx + 1,
                    "student_id": st.id,
                    "student_name": st.full_name,
                    "marks_obtained": float(er.marks_obtained or 0),
                    "percentage": round((float(er.marks_obtained or 0) / max_m) * 100, 1) if max_m > 0 else 0.0,
                }
                for idx, (er, st) in enumerate(results)
            ],
        },
        request,
    )
