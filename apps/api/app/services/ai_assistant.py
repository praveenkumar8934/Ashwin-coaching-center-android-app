from __future__ import annotations

import ast
import json
import operator
import re
import time
import urllib.error
import urllib.request
from datetime import date
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import (
    Batch,
    Exam,
    ExamResult,
    FeeInvoice,
    HomeworkAssignment,
    HomeworkSubmission,
    Student,
    StudentAttendance,
    StudyMaterial,
    TimetableSlot,
)

_SAFE_OPS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
    ast.USub: operator.neg,
    ast.UAdd: operator.pos,
}


def _eval_ast(node: ast.AST) -> float:
    if isinstance(node, ast.Expression):
        return _eval_ast(node.body)
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
        return float(node.value)
    if isinstance(node, ast.BinOp) and type(node.op) in _SAFE_OPS:
        left = _eval_ast(node.left)
        right = _eval_ast(node.right)
        if isinstance(node.op, (ast.Div, ast.FloorDiv, ast.Mod)) and right == 0:
            raise ValueError("Division by zero")
        if isinstance(node.op, ast.Pow) and abs(right) > 20:
            raise ValueError("Exponent too large")
        return float(_SAFE_OPS[type(node.op)](left, right))
    if isinstance(node, ast.UnaryOp) and type(node.op) in _SAFE_OPS:
        return float(_SAFE_OPS[type(node.op)](_eval_ast(node.operand)))
    raise ValueError("Unsupported expression")


def _try_solve_math(text: str) -> str | None:
    cleaned = text.lower().strip()
    cleaned = cleaned.replace("^", "**").replace("×", "*").replace("÷", "/")
    match = re.search(r"([0-9]+(?:\.[0-9]+)?(?:\s*[\+\-\*\/\%\(\)]\s*|\s*\*\*\s*)[0-9\.\s\+\-\*\/\%\(\)]+)", cleaned)
    if not match:
        return None
    expr = match.group(1).strip()
    if not any(op in expr for op in ["+", "-", "*", "/", "%"]):
        return None
    try:
        tree = ast.parse(expr, mode="eval")
        val = _eval_ast(tree)
        formatted = str(int(val)) if val.is_integer() else f"{val:.4f}".rstrip("0").rstrip(".")
        return f"Calculation:\n`{expr.replace('**', '^')} = {formatted}`"
    except Exception:
        return None


def _build_student_context(db: Session, student: Student) -> dict[str, Any]:
    batch = db.get(Batch, student.batch_id) if student.batch_id else None
    today = date.today()
    day_of_week = today.weekday()

    att_rows = db.scalars(
        select(StudentAttendance).where(StudentAttendance.student_id == student.id)
    ).all()
    total_att = len(att_rows)
    present_att = sum(1 for r in att_rows if r.status in ("present", "late"))
    att_pct = round((present_att / total_att) * 100, 1) if total_att else 100.0

    hw_rows = []
    if student.batch_id:
        assignments = db.scalars(
            select(HomeworkAssignment)
            .where(HomeworkAssignment.batch_id == student.batch_id)
            .order_by(HomeworkAssignment.due_date.asc())
            .limit(8)
        ).all()
        sub_ids = set(
            db.scalars(
                select(HomeworkSubmission.assignment_id).where(
                    HomeworkSubmission.student_id == student.id
                )
            ).all()
        )
        for hw in assignments:
            hw_rows.append(
                {
                    "title": hw.title,
                    "subject": hw.subject_name or "General",
                    "due_date": hw.due_date.isoformat(),
                    "submitted": hw.id in sub_ids,
                }
            )

    exams = []
    if student.batch_id:
        exam_rows = db.scalars(
            select(Exam)
            .where(Exam.batch_id == student.batch_id, Exam.exam_date >= today)
            .order_by(Exam.exam_date.asc())
            .limit(5)
        ).all()
        for ex in exam_rows:
            exams.append(
                {
                    "title": ex.title,
                    "subject": ex.subject_name or "All Subjects",
                    "exam_date": ex.exam_date.isoformat(),
                    "max_marks": float(ex.max_marks),
                }
            )

    recent_results = []
    res_rows = db.execute(
        select(ExamResult, Exam)
        .join(Exam, Exam.id == ExamResult.exam_id)
        .where(ExamResult.student_id == student.id, Exam.status == "published")
        .order_by(Exam.exam_date.desc())
        .limit(4)
    ).all()
    for er, ex in res_rows:
        recent_results.append(
            {
                "title": ex.title,
                "marks": float(er.marks_obtained),
                "max_marks": float(ex.max_marks),
            }
        )

    today_slots = []
    if student.batch_id:
        slots = db.scalars(
            select(TimetableSlot)
            .where(TimetableSlot.batch_id == student.batch_id, TimetableSlot.day_of_week == day_of_week)
            .order_by(TimetableSlot.start_time.asc())
        ).all()
        for sl in slots:
            today_slots.append(
                {
                    "subject": sl.subject_name or "Class",
                    "start": sl.start_time.strftime("%I:%M %p"),
                    "end": sl.end_time.strftime("%I:%M %p"),
                    "room": sl.room_name or "Main Hall",
                }
            )

    pending_fees_paise = (
        db.scalar(
            select(func.coalesce(func.sum(FeeInvoice.balance_paise), 0)).where(
                FeeInvoice.student_id == student.id,
                FeeInvoice.status.in_(["issued", "partially_paid", "overdue"]),
            )
        )
        or 0
    )

    materials_count = 0
    if student.batch_id:
        materials_count = (
            db.scalar(
                select(func.count(StudyMaterial.id)).where(StudyMaterial.batch_id == student.batch_id)
            )
            or 0
        )

    return {
        "name": student.full_name,
        "grade": student.grade_name,
        "batch": batch.name if batch else "Unassigned",
        "admission_number": student.admission_number,
        "attendance": {"present": present_att, "total": total_att, "pct": att_pct},
        "homework": hw_rows,
        "upcoming_exams": exams,
        "recent_results": recent_results,
        "today_classes": today_slots,
        "pending_fees_rupees": round(pending_fees_paise / 100, 2),
        "materials_count": int(materials_count),
    }


_OPENROUTER_PRIORITY_FREE = [
    "google/gemma-4-31b-it:free",
    "google/gemma-4-26b-a4b-it:free",
    "nvidia/nemotron-3-ultra-550b-a55b:free",
    "nvidia/nemotron-3.5-lightning:free",
    "z-ai/glm-5.3:free",
    "prime-intellect/intellect-4:free",
    "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
    "liquid/lfm-3-1.7b:free",
    "openrouter/free",
]

_free_models_cache: tuple[float, list[str]] = (0.0, [])
_rate_limited_until: dict[str, float] = {}


def _get_openrouter_free_models() -> list[str]:
    global _free_models_cache
    now = time.time()
    cached_at, cached_list = _free_models_cache
    if cached_list and (now - cached_at) < 900:
        return cached_list

    discovered: list[str] = []
    try:
        req = urllib.request.Request(
            "https://openrouter.ai/api/v1/models",
            headers={"User-Agent": "CoachingOS/1.0"},
        )
        with urllib.request.urlopen(req, timeout=8) as resp:
            items = json.loads(resp.read().decode("utf-8")).get("data", [])
            discovered = [
                m["id"]
                for m in items
                if isinstance(m.get("id"), str)
                and m["id"].endswith(":free")
                and not m["id"].startswith("~")
            ]
    except Exception:
        discovered = []

    merged: list[str] = []
    for mid in [*_OPENROUTER_PRIORITY_FREE, *discovered]:
        if mid not in merged:
            merged.append(mid)

    _free_models_cache = (now, merged)
    return merged


def _call_openrouter(
    api_key: str,
    message: str,
    history: list[dict[str, str]],
    ctx: dict[str, Any],
) -> tuple[str, str] | None:
    system_prompt = (
        "You are Ashwin AI Assistant, a friendly, accurate, and concise personal tutor and academic coach for "
        f"Ashwin Coaching Center. Student context (JSON): {json.dumps(ctx)}. "
        "Help the student with their studies (Maths, Physics, Chemistry, Biology, English, competitive exam prep) "
        "and answer questions about their attendance, homework, exams, timetable, and fees using the provided context. "
        "Keep answers clear, structured, and encouraging."
    )
    messages: list[dict[str, str]] = [{"role": "system", "content": system_prompt}]
    for item in history[-6:]:
        role = "assistant" if item.get("role") == "assistant" else "user"
        messages.append({"role": role, "content": item.get("content", "")})
    messages.append({"role": "user", "content": message})

    now = time.time()
    models = _get_openrouter_free_models()
    candidates = [m for m in models if _rate_limited_until.get(m, 0.0) <= now]
    if not candidates:
        candidates = models

    for model_id in candidates[:3]:
        payload = json.dumps(
            {
                "model": model_id,
                "messages": messages,
                "temperature": 0.6,
                "max_tokens": 700,
            }
        ).encode("utf-8")
        req = urllib.request.Request(
            "https://openrouter.ai/api/v1/chat/completions",
            data=payload,
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
                "HTTP-Referer": "https://ashwincoaching.local",
                "X-Title": "Ashwin Coaching Center AI Assistant",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=6) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                content = (
                    data.get("choices", [{}])[0]
                    .get("message", {})
                    .get("content", "")
                )
                if isinstance(content, str) and content.strip():
                    used_model = data.get("model") or model_id
                    return content.strip(), str(used_model)
        except urllib.error.HTTPError as exc:
            if exc.code in (402, 404, 429, 500, 502, 503):
                _rate_limited_until[model_id] = time.time() + 90
                continue
            continue
        except (urllib.error.URLError, KeyError, IndexError, TimeoutError, ValueError):
            _rate_limited_until[model_id] = time.time() + 30
            continue
    return None


def _call_gemini(api_key: str, message: str, history: list[dict[str, str]], ctx: dict[str, Any]) -> str | None:
    system_prompt = (
        "You are Ashwin AI Assistant, a friendly and concise personal tutor and academic coach for "
        f"Ashwin Coaching Center. Student context (JSON): {json.dumps(ctx)}. "
        "Help the student with their studies (Maths, Science, Physics, Chemistry, Biology, English, exam prep) "
        "and answer questions about their attendance, homework, exams, timetable, and fees using the provided context. "
        "Keep answers clear, structured, and encouraging."
    )
    contents: list[dict[str, Any]] = []
    for item in history[-6:]:
        role = "model" if item.get("role") == "assistant" else "user"
        contents.append({"role": role, "parts": [{"text": item.get("content", "")}]})
    contents.append({"role": "user", "parts": [{"text": message}]})

    payload = json.dumps(
        {
            "system_instruction": {"parts": [{"text": system_prompt}]},
            "contents": contents,
            "generationConfig": {"temperature": 0.6, "maxOutputTokens": 600},
        }
    ).encode("utf-8")
    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={api_key}"
    req = urllib.request.Request(url, data=payload, headers={"Content-Type": "application/json"}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            return data["candidates"][0]["content"]["parts"][0]["text"].strip()
    except (urllib.error.URLError, KeyError, IndexError, TimeoutError, ValueError):
        return None


_CONCEPT_GUIDE: list[tuple[tuple[str, ...], str]] = [
    (
        ("newton", "laws of motion", "inertia"),
        "**Newton's Laws of Motion:**\n"
        "1. **First Law (Inertia):** An object stays at rest or in uniform motion unless acted on by a net external force.\n"
        "2. **Second Law:** `F = m × a` (Force = mass × acceleration). Unit: Newton (N).\n"
        "3. **Third Law:** For every action, there is an equal and opposite reaction.",
    ),
    (
        ("ohm", "resistance", "voltage", "current"),
        "**Ohm's Law:**\n`V = I × R`\n"
        "- `V` = Voltage (Volts)\n- `I` = Current (Amperes)\n- `R` = Resistance (Ohms, Ω)\n"
        "At constant temperature, current through a conductor is directly proportional to the potential difference across it.",
    ),
    (
        ("quadratic", "discriminant", "roots"),
        "**Quadratic Formula:**\nFor `ax² + bx + c = 0` (`a ≠ 0`):\n`x = (-b ± √(b² - 4ac)) / (2a)`\n"
        "- Discriminant `D = b² - 4ac`:\n"
        "  • `D > 0`: 2 distinct real roots\n  • `D = 0`: 2 equal real roots\n  • `D < 0`: No real roots",
    ),
    (
        ("pythagoras", "hypotenuse", "right triangle"),
        "**Pythagoras Theorem:**\nIn a right-angled triangle:\n`Hypotenuse² = Base² + Perpendicular²` (`c² = a² + b²`).\n"
        "Common triplets: (3, 4, 5), (5, 12, 13), (8, 15, 17).",
    ),
    (
        ("photosynthesis", "chlorophyll"),
        "**Photosynthesis:**\n`6CO₂ + 6H₂O --(Sunlight, Chlorophyll)--> C₆H₁₂O₆ + 6O₂`\n"
        "Plants convert carbon dioxide and water into glucose and oxygen inside chloroplasts.",
    ),
    (
        ("trigonometry", "sin", "cos", "tan"),
        "**Basic Trigonometry Identities:**\n"
        "• `sin θ = Opposite / Hypotenuse`\n• `cos θ = Adjacent / Hypotenuse`\n• `tan θ = sin θ / cos θ`\n"
        "• `sin²θ + cos²θ = 1`\n• `1 + tan²θ = sec²θ`",
    ),
    (
        ("study plan", "timetable", "revision", "prepare", "tips"),
        "**Smart 3-Step Coaching Study Plan:**\n"
        "1. **45–10 Pomodoro:** Study 45 mins focused, take a 10 min break.\n"
        "2. **Active Recall:** After reading notes, close the book and solve 5–10 problems without peeking.\n"
        "3. **Daily Revision:** Spend 20 mins before sleep reviewing today's formulas and mistakes.",
    ),
]


def _built_in_reply(message: str, ctx: dict[str, Any]) -> tuple[str, list[str]]:
    q = message.lower().strip()
    first_name = ctx["name"].split(" ")[0]

    math_ans = _try_solve_math(message)
    if math_ans:
        return (
            f"{math_ans}\n\nNeed help with another calculation or formula, {first_name}?",
            ["Explain Quadratic Formula", "My Pending Homework", "Make a Study Plan"],
        )

    if any(k in q for k in ("attendance", "absent", "present", "shortage")):
        att = ctx["attendance"]
        status_note = (
            "Great job! You are comfortably above the 75% requirement."
            if att["pct"] >= 75
            else "Heads up: your attendance is below 75%. Try not to miss upcoming classes."
        )
        return (
            f"**Your Attendance Summary ({ctx['batch']}):**\n"
            f"• Attendance: **{att['pct']}%**\n"
            f"• Classes Attended: **{att['present']} / {att['total']}**\n\n{status_note}",
            ["Today's Classes", "Pending Homework", "Upcoming Exams"],
        )

    if any(k in q for k in ("homework", "assignment", "submit")):
        pending = [h for h in ctx["homework"] if not h["submitted"]]
        if not pending:
            return (
                f"You're all caught up, {first_name}! You have **0 pending homework** assignments right now.",
                ["Check Upcoming Exams", "My Attendance %", "Make a Study Plan"],
            )
        lines = [f"• **{h['title']}** ({h['subject']}) — Due `{h['due_date']}`" for h in pending[:5]]
        return (
            f"You have **{len(pending)} pending homework** item(s):\n" + "\n".join(lines) + "\n\nOpen **Homework** from Home to submit.",
            ["Make a Study Plan", "Upcoming Exams", "My Attendance %"],
        )

    if any(k in q for k in ("exam", "test", "result", "marks", "score")):
        parts: list[str] = []
        if ctx["upcoming_exams"]:
            ex_lines = [f"• **{e['title']}** ({e['subject']}) — `{e['exam_date']}` ({int(e['max_marks'])} marks)" for e in ctx["upcoming_exams"]]
            parts.append("**Upcoming Exams:**\n" + "\n".join(ex_lines))
        else:
            parts.append("**Upcoming Exams:** No exams scheduled right now.")
        if ctx["recent_results"]:
            res_lines = [f"• **{r['title']}**: {r['marks']}/{int(r['max_marks'])}" for r in ctx["recent_results"]]
            parts.append("**Recent Results:**\n" + "\n".join(res_lines))
        return (
            "\n\n".join(parts),
            ["Make a Study Plan", "Pending Homework", "Explain Ohm's Law"],
        )

    if any(k in q for k in ("timetable", "schedule", "today", "class")):
        if not ctx["today_classes"]:
            return (
                f"No classes are scheduled for today in **{ctx['batch']}**. Check the **Academics** tab for your full weekly timetable.",
                ["Pending Homework", "Upcoming Exams", "My Attendance %"],
            )
        lines = [f"• **{c['subject']}**: {c['start']} – {c['end']} ({c['room']})" for c in ctx["today_classes"]]
        return (
            f"**Today's Classes ({ctx['batch']}):**\n" + "\n".join(lines),
            ["Pending Homework", "My Attendance %", "Upcoming Exams"],
        )

    if any(k in q for k in ("fee", "fees", "due", "payment", "receipt")):
        due = ctx["pending_fees_rupees"]
        if due <= 0:
            return (
                "Your fee account is **100% clear (₹0 pending)**! You can view receipts anytime in Profile → Fees & Receipts.",
                ["My Attendance %", "Pending Homework", "Today's Classes"],
            )
        return (
            f"Your current pending fee balance is **₹{due:,.0f}**. Open **Profile → Fees & Receipts** to view details or pay online.",
            ["My Attendance %", "Today's Classes", "Upcoming Exams"],
        )

    for keywords, explanation in _CONCEPT_GUIDE:
        if any(k in q for k in keywords):
            return (
                explanation,
                ["Explain Quadratic Formula", "Explain Newton's Laws", "Make a Study Plan"],
            )

    if any(k in q for k in ("hi", "hello", "hey", "namaste")):
        return (
            f"Hi {first_name}! I'm **Ashwin AI Assistant** for **{ctx['grade']} ({ctx['batch']})**.\n\n"
            "Ask me about:\n"
            "• Your **attendance, homework, exams, timetable, or fees**\n"
            "• **Maths calculations** (e.g. `(24 * 15) / 6`) or **Science/Maths concepts** (Newton's Laws, Ohm's Law, Quadratic Formula, Trigonometry)\n"
            "• A personalized **study & revision plan**!",
            ["My Attendance %", "Pending Homework", "Upcoming Exams", "Explain Newton's Laws"],
        )

    return (
        f"Here's how I can help you right now, {first_name} ({ctx['grade']}):\n"
        "• Ask about your **Attendance %**, **Pending Homework**, **Today's Classes**, **Upcoming Exams**, or **Fees**\n"
        "• Type a **math expression** like `125 * 8 + 40` to solve it instantly\n"
        "• Ask for key concepts like **Newton's Laws**, **Ohm's Law**, **Quadratic Formula**, **Trigonometry**, **Photosynthesis**, or a **Study Plan**\n\n"
        "For detailed chapter doubts, you can also tap **Ask Doubt** on your Home screen to message your batch teacher directly.",
        ["My Attendance %", "Pending Homework", "Today's Classes", "Make a Study Plan"],
    )


def generate_ai_reply(
    db: Session,
    student: Student,
    message: str,
    history: list[dict[str, str]] | None = None,
) -> dict[str, Any]:
    ctx = _build_student_context(db, student)
    settings = get_settings()
    hist = history or []

    if settings.openrouter_api_key.strip():
        or_res = _call_openrouter(settings.openrouter_api_key.strip(), message, hist, ctx)
        if or_res:
            reply_text, model_used = or_res
            return {
                "reply": reply_text,
                "source": f"openrouter:{model_used}",
                "suggestions": ["My Attendance %", "Pending Homework", "Upcoming Exams", "Make a Study Plan"],
            }

    if settings.gemini_api_key.strip():
        gem_text = _call_gemini(settings.gemini_api_key.strip(), message, hist, ctx)
        if gem_text:
            return {
                "reply": gem_text,
                "source": "gemini",
                "suggestions": ["My Attendance %", "Pending Homework", "Upcoming Exams", "Make a Study Plan"],
            }

    reply, suggestions = _built_in_reply(message, ctx)
    return {
        "reply": reply,
        "source": "coachingos_ai",
        "suggestions": suggestions,
    }


def generate_admin_ai_reply(
    db: Session,
    message: str,
    history: list[dict[str, str]] | None = None,
) -> dict[str, Any]:
    from app.models import Enquiry, Expense, LeaveRequest, Payment, StaffProfile, StudentDoubt

    today = date.today()
    month_start = today.replace(day=1)

    total_students = db.scalar(select(func.count(Student.id))) or 0
    active_students = db.scalar(select(func.count(Student.id)).where(Student.status == "active")) or 0
    total_teachers = db.scalar(select(func.count(StaffProfile.id)).where(StaffProfile.is_teacher.is_(True), StaffProfile.status == "active")) or 0
    total_batches = db.scalar(select(func.count(Batch.id)).where(Batch.status == "active")) or 0

    att_total = db.scalar(select(func.count(StudentAttendance.id)).where(StudentAttendance.attendance_date == today)) or 0
    att_present = (
        db.scalar(
            select(func.count(StudentAttendance.id)).where(
                StudentAttendance.attendance_date == today,
                StudentAttendance.status.in_(["present", "late"]),
            )
        )
        or 0
    )
    att_absent = (
        db.scalar(
            select(func.count(StudentAttendance.id)).where(
                StudentAttendance.attendance_date == today,
                StudentAttendance.status == "absent",
            )
        )
        or 0
    )
    absent_names = list(
        db.scalars(
            select(Student.full_name)
            .join(StudentAttendance, StudentAttendance.student_id == Student.id)
            .where(StudentAttendance.attendance_date == today, StudentAttendance.status == "absent")
            .limit(10)
        ).all()
    )

    pending_fees_paise = (
        db.scalar(
            select(func.coalesce(func.sum(FeeInvoice.balance_paise), 0)).where(
                FeeInvoice.status.in_(["issued", "partially_paid", "overdue"])
            )
        )
        or 0
    )
    monthly_collected_paise = (
        db.scalar(
            select(func.coalesce(func.sum(Payment.amount_paise), 0)).where(
                Payment.status == "captured",
                Payment.paid_at >= month_start,
            )
        )
        or 0
    )
    monthly_expenses_paise = (
        db.scalar(
            select(func.coalesce(func.sum(Expense.amount_paise), 0)).where(Expense.expense_date >= month_start)
        )
        or 0
    )
    pending_enquiries = db.scalar(select(func.count(Enquiry.id)).where(Enquiry.status.in_(["new", "pending_approval"]))) or 0
    pending_leaves = db.scalar(select(func.count(LeaveRequest.id)).where(LeaveRequest.status == "pending")) or 0
    open_doubts = db.scalar(select(func.count(StudentDoubt.id)).where(StudentDoubt.status == "open")) or 0

    ctx = {
        "name": "Admin",
        "grade": "Institute Control",
        "batch": f"{total_batches} active batches",
        "today": today.isoformat(),
        "total_students": int(total_students),
        "active_students": int(active_students),
        "inactive_students": max(0, int(total_students) - int(active_students)),
        "total_teachers": int(total_teachers),
        "today_attendance": f"{att_present}/{att_total} present, {att_absent} absent",
        "absent_students": absent_names,
        "pending_fees_inr": round(int(pending_fees_paise) / 100, 2),
        "monthly_collected_inr": round(int(monthly_collected_paise) / 100, 2),
        "monthly_expenses_inr": round(int(monthly_expenses_paise) / 100, 2),
        "pending_enquiries": int(pending_enquiries),
        "pending_leaves": int(pending_leaves),
        "open_doubts": int(open_doubts),
    }

    settings = get_settings()
    hist = history or []
    admin_prompt = f"[ADMIN LIVE INSTITUTE DATA: {json.dumps(ctx)}]\nAdmin question: {message}"

    if settings.openrouter_api_key.strip():
        or_res = _call_openrouter(settings.openrouter_api_key.strip(), admin_prompt, hist, ctx)
        if or_res:
            return {
                "reply": or_res[0],
                "source": f"openrouter:{or_res[1]}",
                "suggestions": ["Today's Attendance", "Pending Fees", "Pending Requests", "Monthly Revenue"],
            }

    if settings.gemini_api_key.strip():
        gem_text = _call_gemini(settings.gemini_api_key.strip(), admin_prompt, hist, ctx)
        if gem_text:
            return {
                "reply": gem_text,
                "source": "gemini",
                "suggestions": ["Today's Attendance", "Pending Fees", "Pending Requests", "Monthly Revenue"],
            }

    q = message.lower()
    if any(k in q for k in ("fee", "due", "pending", "revenue", "money", "collect", "expense")):
        reply = (
            f"Financial Overview ({today.isoformat()}):\n"
            f"• Monthly Fee Collection: Rs. {ctx['monthly_collected_inr']:,.0f}\n"
            f"• Total Pending Fee Dues: Rs. {ctx['pending_fees_inr']:,.0f}\n"
            f"• Monthly Expenses: Rs. {ctx['monthly_expenses_inr']:,.0f}"
        )
    elif any(k in q for k in ("attend", "absent", "present", "today")):
        abs_str = ", ".join(absent_names) if absent_names else "None marked absent yet"
        reply = (
            f"Today's Attendance ({today.isoformat()}):\n"
            f"• Present: {att_present} / {att_total} marked\n"
            f"• Absent: {att_absent}\n"
            f"• Absent Students: {abs_str}"
        )
    elif any(k in q for k in ("request", "enquiry", "admission", "leave", "doubt", "pending")):
        reply = (
            "Pending Approvals & Inbox:\n"
            f"• Admission / Student Enquiries: {pending_enquiries}\n"
            f"• Pending Leave Requests: {pending_leaves}\n"
            f"• Open Student Doubts: {open_doubts}"
        )
    else:
        reply = (
            f"Ashwin Coaching Live Summary ({today.isoformat()}):\n"
            f"• Students: {active_students} active ({ctx['inactive_students']} inactive) across {total_batches} batches\n"
            f"• Teachers: {total_teachers} active faculty\n"
            f"• Today's Attendance: {att_present}/{att_total} present, {att_absent} absent\n"
            f"• Monthly Collection: Rs. {ctx['monthly_collected_inr']:,.0f} | Pending Dues: Rs. {ctx['pending_fees_inr']:,.0f}\n"
            f"• Pending Enquiries: {pending_enquiries} | Leaves: {pending_leaves} | Open Doubts: {open_doubts}"
        )

    return {
        "reply": reply,
        "source": "coachingos_admin_ai",
        "suggestions": ["Today's Attendance", "Pending Fees", "Pending Requests", "Institute Summary"],
    }
