from __future__ import annotations

import csv
import io
from datetime import UTC, date, datetime, timedelta
from typing import Literal
from urllib.parse import urlparse

from fastapi import APIRouter, BackgroundTasks, Depends, Query, Request
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import case, delete, func, select
from sqlalchemy.orm import Session

from app.core.cache import rate_limit
from app.core.database import get_db
from app.core.deps import AuthContext, get_linked_children, require_roles, write_audit
from app.core.exceptions import AppError
from app.core.ids import new_uuid7
from app.core.responses import ok
from app.core.security import hash_password, normalize_indian_phone
from app.services.notifications import dispatch_notifications
from app.models import (
    AcademicEvent,
    AuditLog,
    AuthSession,
    Batch,
    BatchSubject,
    CommunicationLog,
    Enquiry,
    Exam,
    ExamResult,
    FacultyRating,
    FeeInvoice,
    FeeStructure,
    GalleryItem,
    Guardian,
    HomeworkAssignment,
    HomeworkSubmission,
    InstituteProfile,
    Notification,
    Payment,
    PtmSlot,
    QuizAttempt,
    ReferralCoupon,
    Role,
    StaffProfile,
    Student,
    StudentAttendance,
    StudentGuardian,
    TeacherAttendance,
    TimetableSlot,
    User,
    UserRole,
)

router = APIRouter(prefix="/api/v1/admin", tags=["Admin 20-Module Control"])


# ---------------------------------------------------------------------------
# DTOs
# ---------------------------------------------------------------------------

class PromoteStudentsPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    student_ids: list[str] = Field(min_length=1)
    next_grade_name: str = Field(min_length=1, max_length=60)
    next_batch_id: str | None = None


class ImportStudentsCsvPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    csv_text: str = Field(min_length=3)
    default_grade_name: str = Field(default="Class 10", max_length=60)
    default_batch_id: str | None = None


class ParentCreatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    full_name: str = Field(min_length=2, max_length=150)
    phone: str = Field(min_length=10, max_length=20)
    email: str | None = Field(default=None, max_length=255)
    student_ids: list[str] = Field(default_factory=list)
    relationship: str = Field(default="parent", max_length=30)


class ParentUpdatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    full_name: str | None = Field(default=None, min_length=2, max_length=150)
    phone: str | None = Field(default=None, min_length=10, max_length=20)
    email: str | None = Field(default=None, max_length=255)
    student_ids: list[str] | None = None
    login_active: bool | None = None


class TeacherAttendanceMarkPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    attendance_date: date
    records: list[dict[str, str]]  # [{"teacher_staff_id": "...", "status": "present|absent|late|leave"}]


class FeeStructureCreatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str = Field(min_length=2, max_length=150)
    grade_name: str = Field(default="All", max_length=60)
    batch_id: str | None = None
    frequency: Literal["monthly", "quarterly", "yearly", "one_time"] = "monthly"
    amount_paise: int = Field(gt=0)
    late_fee_paise: int = Field(ge=0, default=0)
    discount_paise: int = Field(ge=0, default=0)


class BatchFeeAssignPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    batch_id: str
    period_label: str = Field(min_length=2, max_length=80)
    due_date: date
    amount_paise: int = Field(gt=0)
    discount_paise: int = Field(ge=0, default=0)


class RefundPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    payment_id: str
    reason: str = Field(min_length=2, max_length=200)


class CommunicationCreatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    recipient_name: str = Field(min_length=1, max_length=150)
    recipient_phone: str = Field(min_length=5, max_length=30)
    recipient_role: str = Field(default="parent", max_length=30)
    channel: Literal["whatsapp", "call", "sms", "in_app"] = "whatsapp"
    message: str = Field(default="", max_length=1000)


class GalleryCreatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str = Field(min_length=2, max_length=180)
    category: Literal["campus", "event", "topper", "achievement"] = "campus"
    image_url: str = Field(min_length=4, max_length=500)
    caption: str = Field(default="", max_length=500)


class AcademicEventCreatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str = Field(min_length=2, max_length=180)
    event_type: Literal["holiday", "exam", "ptm", "event", "fee_due"] = "event"
    event_date: date
    description: str = Field(default="", max_length=500)


class UserStatusPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: Literal["active", "suspended", "deactivated"]


class CreateStaffUserPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    full_name: str = Field(min_length=2, max_length=150)
    email: str = Field(min_length=4, max_length=255)
    phone: str = Field(min_length=10, max_length=20)
    password: str = Field(min_length=6, max_length=100)
    role_code: Literal["admin", "teacher", "accountant", "receptionist"] = "admin"


class InstituteSettingsPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str | None = Field(default=None, min_length=2, max_length=180)
    support_phone: str | None = Field(default=None, min_length=10, max_length=20)
    email: str | None = Field(default=None, max_length=255)
    address: str | None = Field(default=None, max_length=255)
    attendance_mode: Literal["session", "daily"] | None = None


# ---------------------------------------------------------------------------
# Module 2: Student Promotion & CSV Import/Export
# ---------------------------------------------------------------------------

@router.post("/students/promote")
def promote_students(
    payload: PromoteStudentsPayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    updated = 0
    for sid in payload.student_ids:
        st = db.get(Student, sid)
        if st:
            st.grade_name = payload.next_grade_name.strip()
            if payload.next_batch_id is not None:
                st.batch_id = payload.next_batch_id or None
            updated += 1
    write_audit(db, action="students.promoted", entity_type="student", actor=ctx.user, actor_role=ctx.role_code, request=request, after_json={"count": updated, "next_grade": payload.next_grade_name})
    db.commit()
    return ok({"promoted_count": updated}, request)


@router.post("/students/import-csv")
def import_students_csv(
    payload: ImportStudentsCsvPayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    lines = [ln.strip() for ln in payload.csv_text.splitlines() if ln.strip()]
    created = 0
    year = date.today().year
    base_count = (db.scalar(select(func.count(Student.id))) or 0) + 1
    for idx, line in enumerate(lines):
        if idx == 0 and "name" in line.lower():
            continue
        parts = [p.strip() for p in line.split(",")]
        if not parts or len(parts[0]) < 2:
            continue
        full_name = parts[0]
        grade_name = parts[1] if len(parts) > 1 and parts[1] else payload.default_grade_name
        adm_no = f"ACC-{year}-{base_count + created:04d}"
        st = Student(
            admission_number=adm_no,
            full_name=full_name,
            grade_name=grade_name,
            batch_id=payload.default_batch_id,
            admission_date=date.today(),
            status="active",
        )
        db.add(st)
        created += 1
    write_audit(db, action="students.imported_csv", entity_type="student", actor=ctx.user, actor_role=ctx.role_code, request=request, after_json={"created": created})
    db.commit()
    return ok({"imported_count": created}, request)


def _safe_csv_cell(val: str) -> str:
    s = str(val or "")
    if s and s[0] in ("=", "+", "-", "@", "\t", "\r"):
        return f"'{s}"
    return s


@router.get("/students/export-csv")
def export_students_csv(
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "accountant")),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        select(Student, Batch)
        .outerjoin(Batch, Batch.id == Student.batch_id)
        .order_by(Student.admission_number.asc())
    ).all()
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["AdmissionNo", "FullName", "Grade", "Batch", "Status", "AdmissionDate"])
    for st, b in rows:
        bname = b.name if b else "Unassigned"
        writer.writerow([
            _safe_csv_cell(st.admission_number),
            _safe_csv_cell(st.full_name),
            _safe_csv_cell(st.grade_name),
            _safe_csv_cell(bname),
            _safe_csv_cell(st.status),
            st.admission_date.isoformat(),
        ])
    return ok({"csv": buf.getvalue().rstrip("\r\n"), "count": len(rows)}, request)


# ---------------------------------------------------------------------------
# Module 4: Parent Management
# ---------------------------------------------------------------------------

@router.get("/parents")
def list_parents(
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "receptionist")),
    db: Session = Depends(get_db),
):
    guardians = db.scalars(select(Guardian).order_by(Guardian.full_name.asc())).all()
    items = []
    for g in guardians:
        u = db.get(User, g.user_id)
        child_rows = db.execute(
            select(Student, StudentGuardian.relationship)
            .join(StudentGuardian, StudentGuardian.student_id == Student.id)
            .where(StudentGuardian.guardian_id == g.id, StudentGuardian.is_active.is_(True))
        ).all()
        items.append({
            "id": g.id,
            "user_id": g.user_id,
            "full_name": g.full_name,
            "phone": g.phone,
            "email": u.email if u else None,
            "login_status": u.status if u else "inactive",
            "children": [{"id": st.id, "full_name": st.full_name, "grade_name": st.grade_name, "relationship": rel} for st, rel in child_rows],
        })
    return ok(items, request)


@router.post("/parents", status_code=201)
def create_parent(
    payload: ParentCreatePayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    norm_phone = normalize_indian_phone(payload.phone)
    if not norm_phone:
        raise AppError(422, "INVALID_PHONE", "Enter a valid 10-digit mobile number.")
    u = db.scalar(select(User).where(User.phone == norm_phone))
    if not u:
        parent_role = db.scalar(select(Role).where(Role.code == "parent"))
        u = User(phone=norm_phone, email=payload.email, full_name=payload.full_name.strip(), status="active")
        db.add(u)
        db.flush()
        if parent_role:
            db.add(UserRole(user_id=u.id, role_id=parent_role.id, is_active=True))
    g = db.scalar(select(Guardian).where(Guardian.phone == norm_phone))
    if not g:
        g = Guardian(user_id=u.id, full_name=payload.full_name.strip(), phone=norm_phone)
        db.add(g)
        db.flush()
    for sid in payload.student_ids:
        if db.get(Student, sid):
            exists = db.scalar(select(StudentGuardian).where(StudentGuardian.student_id == sid, StudentGuardian.guardian_id == g.id))
            if not exists:
                db.add(StudentGuardian(student_id=sid, guardian_id=g.id, relationship=payload.relationship, is_active=True))
    write_audit(db, action="parent.created", entity_type="guardian", entity_id=g.id, actor=ctx.user, actor_role=ctx.role_code, request=request)
    db.commit()
    return ok({"id": g.id, "full_name": g.full_name, "phone": g.phone}, request)


@router.patch("/parents/{guardian_id}")
def update_parent(
    guardian_id: str,
    payload: ParentUpdatePayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    g = db.get(Guardian, guardian_id)
    if not g:
        raise AppError(404, "PARENT_NOT_FOUND", "Parent not found.")
    u = db.get(User, g.user_id)
    if payload.full_name is not None:
        g.full_name = payload.full_name.strip()
        if u:
            u.full_name = g.full_name
    if payload.email is not None and u:
        u.email = payload.email.strip().lower() or None
    if payload.login_active is not None and u:
        u.status = "active" if payload.login_active else "suspended"
    if payload.student_ids is not None:
        db.execute(delete(StudentGuardian).where(StudentGuardian.guardian_id == g.id))
        for sid in payload.student_ids:
            if db.get(Student, sid):
                db.add(StudentGuardian(student_id=sid, guardian_id=g.id, relationship="parent", is_active=True))
    db.commit()
    return ok({"id": g.id, "full_name": g.full_name}, request)


# ---------------------------------------------------------------------------
# Module 5 & 7: Teacher Attendance & Attendance Shortage / Absent Alerts
# ---------------------------------------------------------------------------

@router.get("/teacher-attendance")
def list_teacher_attendance(
    request: Request,
    attendance_date: date | None = Query(default=None),
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    target_date = attendance_date or date.today()
    teachers = db.execute(
        select(StaffProfile, User).join(User, User.id == StaffProfile.user_id).where(StaffProfile.is_teacher.is_(True)).order_by(User.full_name.asc())
    ).all()
    att_map = {
        ta.teacher_staff_id: ta.status
        for ta in db.scalars(select(TeacherAttendance).where(TeacherAttendance.attendance_date == target_date)).all()
    }
    items = [
        {
            "teacher_staff_id": sp.id,
            "full_name": u.full_name,
            "designation": sp.designation,
            "status": att_map.get(sp.id, "present"),
        }
        for sp, u in teachers
    ]
    return ok({"date": target_date.isoformat(), "items": items}, request)


@router.post("/teacher-attendance")
def mark_teacher_attendance(
    payload: TeacherAttendanceMarkPayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    for rec in payload.records:
        tid = rec.get("teacher_staff_id")
        st = rec.get("status", "present")
        if not tid:
            continue
        existing = db.scalar(select(TeacherAttendance).where(TeacherAttendance.teacher_staff_id == tid, TeacherAttendance.attendance_date == payload.attendance_date))
        if existing:
            existing.status = st
            existing.marked_by_user_id = ctx.user.id
        else:
            db.add(TeacherAttendance(teacher_staff_id=tid, attendance_date=payload.attendance_date, status=st, marked_by_user_id=ctx.user.id))
    db.commit()
    return ok({"saved": len(payload.records)}, request)


@router.get("/attendance/shortage")
def attendance_shortage_report(
    request: Request,
    threshold: int = Query(default=75, ge=10, le=100),
    ctx: AuthContext = Depends(require_roles("owner", "admin", "teacher")),
    db: Session = Depends(get_db),
):
    stmt = (
        select(
            Student.id,
            Student.full_name,
            Student.admission_number,
            Student.grade_name,
            func.count(StudentAttendance.id).label("total"),
            func.sum(case((StudentAttendance.status.in_(["present", "late", "excused"]), 1), else_=0)).label("present"),
        )
        .join(StudentAttendance, StudentAttendance.student_id == Student.id)
        .where(Student.status == "active")
    )
    if ctx.role_code == "teacher":
        staff = db.scalar(select(StaffProfile).where(StaffProfile.user_id == ctx.user.id))
        b1 = list(db.scalars(select(Batch.id).where(Batch.primary_teacher_id == staff.id)).all()) if staff else []
        b2 = list(db.scalars(select(BatchSubject.batch_id).where(BatchSubject.teacher_staff_id == staff.id)).all()) if staff else []
        teacher_bids = list(set(b1 + b2))
        if not teacher_bids:
            return ok([], request)
        stmt = stmt.where(Student.batch_id.in_(teacher_bids))
    rows = db.execute(
        stmt.group_by(Student.id, Student.full_name, Student.admission_number, Student.grade_name)
    ).all()
    shortage = []
    for sid, full_name, adm_no, grade_name, total, present in rows:
        if not total:
            continue
        present_cnt = int(present or 0)
        pct = round((present_cnt / total) * 100, 1)
        if pct < threshold:
            shortage.append(
                {
                    "student_id": sid,
                    "full_name": full_name,
                    "admission_number": adm_no,
                    "grade_name": grade_name,
                    "attendance_pct": pct,
                    "present": present_cnt,
                    "total": int(total),
                }
            )
    return ok(shortage, request)


@router.post("/attendance/notify-absent")
def notify_absent_parents(
    request: Request,
    background_tasks: BackgroundTasks,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    today = date.today()
    absent_rows = db.scalars(select(StudentAttendance).where(StudentAttendance.attendance_date == today, StudentAttendance.status == "absent")).all()
    notified = 0
    absent_contacts: list[dict[str, str]] = []
    for row in absent_rows:
        st = db.get(Student, row.student_id)
        if not st:
            continue
        guardians = db.scalars(select(Guardian).join(StudentGuardian, StudentGuardian.guardian_id == Guardian.id).where(StudentGuardian.student_id == st.id)).all()
        recipients = [(g.user_id, "parent", st.id) for g in guardians if g.user_id]
        if recipients:
            created = dispatch_notifications(
                db,
                title="Absence Alert",
                body=f"{st.full_name} was marked absent today ({today.isoformat()}).",
                category="attendance",
                severity="warning",
                recipients=recipients,
                sender_id=ctx.user.id,
                sender_name=ctx.user.full_name,
                sender_role=ctx.role_code,
                batch_id=st.batch_id,
                entity_type="student",
                entity_id=st.id,
                background_tasks=background_tasks,
            )
            notified += len(created)
        for g in guardians:
            if g.phone:
                absent_contacts.append(
                    {
                        "student_name": st.full_name,
                        "parent_name": g.full_name,
                        "parent_phone": g.phone,
                        "whatsapp_text": f"Namaste {g.full_name}, {st.full_name} was marked ABSENT today ({today.isoformat()}) at Ashwin Coaching Center.",
                    }
                )
    db.commit()
    return ok({"notified_count": notified, "absent_contacts": absent_contacts}, request)


# ---------------------------------------------------------------------------
# Module 8: Fee Structures, Batch Invoices, Reminders & Refunds
# ---------------------------------------------------------------------------

@router.get("/fee-structures")
def list_fee_structures(
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "accountant")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(select(FeeStructure).order_by(FeeStructure.created_at.desc())).all()
    return ok([
        {
            "id": r.id,
            "title": r.title,
            "grade_name": r.grade_name,
            "batch_id": r.batch_id,
            "frequency": r.frequency,
            "amount_paise": r.amount_paise,
            "late_fee_paise": r.late_fee_paise,
            "discount_paise": r.discount_paise,
        }
        for r in rows
    ], request)


@router.post("/fee-structures", status_code=201)
def create_fee_structure(
    payload: FeeStructureCreatePayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "accountant")),
    db: Session = Depends(get_db),
):
    fs = FeeStructure(
        title=payload.title.strip(),
        grade_name=payload.grade_name.strip(),
        batch_id=payload.batch_id or None,
        frequency=payload.frequency,
        amount_paise=payload.amount_paise,
        late_fee_paise=payload.late_fee_paise,
        discount_paise=payload.discount_paise,
    )
    db.add(fs)
    db.commit()
    return ok({"id": fs.id, "title": fs.title}, request)


@router.delete("/fee-structures/{structure_id}")
def delete_fee_structure(
    structure_id: str,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    fs = db.get(FeeStructure, structure_id)
    if fs:
        db.delete(fs)
        db.commit()
    return ok({"deleted": True}, request)


@router.post("/fees/assign-batch")
def assign_batch_fee(
    payload: BatchFeeAssignPayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "accountant")),
    db: Session = Depends(get_db),
):
    students = db.scalars(select(Student).where(Student.batch_id == payload.batch_id, Student.status == "active")).all()
    net = max(0, payload.amount_paise - payload.discount_paise)
    base_count = (db.scalar(select(func.count(FeeInvoice.id))) or 0) + 1
    created = 0
    for idx, st in enumerate(students):
        inv = FeeInvoice(
            invoice_number=f"INV-{date.today().year}-{base_count + idx:05d}",
            student_id=st.id,
            period_label=payload.period_label.strip(),
            due_date=payload.due_date,
            total_paise=net,
            paid_paise=0,
            balance_paise=net,
            status="issued",
        )
        db.add(inv)
        created += 1
    write_audit(db, action="fees.batch_assigned", entity_type="batch", entity_id=payload.batch_id, actor=ctx.user, actor_role=ctx.role_code, request=request, after_json={"invoices_created": created})
    db.commit()
    return ok({"invoices_created": created}, request)


@router.post("/fees/send-reminders")
def send_fee_due_reminders(
    request: Request,
    background_tasks: BackgroundTasks,
    due_within_days: int = Query(default=3, ge=0, le=365),
    only_due_soon: bool = Query(default=False),
    ctx: AuthContext = Depends(require_roles("owner", "admin", "accountant")),
    db: Session = Depends(get_db),
):
    cutoff = date.today() + timedelta(days=due_within_days)
    stmt = select(FeeInvoice).where(
        FeeInvoice.balance_paise > 0,
        FeeInvoice.status.in_(["issued", "partially_paid", "overdue"]),
    )
    if only_due_soon:
        stmt = stmt.where(FeeInvoice.due_date <= cutoff)
    invs = db.scalars(stmt).all()
    sent = 0
    due_contacts: list[dict[str, object]] = []
    for inv in invs:
        st = db.get(Student, inv.student_id)
        if not st:
            continue
        guardians = db.scalars(
            select(Guardian)
            .join(StudentGuardian, StudentGuardian.guardian_id == Guardian.id)
            .where(StudentGuardian.student_id == st.id)
        ).all()
        recipients: list[tuple[str, str, str | None]] = []
        if st.user_id:
            recipients.append((st.user_id, "student", st.id))
        for g in guardians:
            if g.user_id:
                recipients.append((g.user_id, "parent", st.id))
        if recipients:
            created = dispatch_notifications(
                db,
                title=f"Fee Payment Reminder ({inv.period_label})",
                body=f"Pending fee of ₹{inv.balance_paise // 100:,} for {st.full_name} (Due {inv.due_date.isoformat()}).",
                category="fee_reminder",
                severity="warning",
                recipients=recipients,
                sender_id=ctx.user.id,
                sender_name=ctx.user.full_name,
                sender_role=ctx.role_code,
                batch_id=st.batch_id,
                entity_type="fee_invoice",
                entity_id=inv.id,
                background_tasks=background_tasks,
            )
            sent += len(created)
        phone = next((g.phone for g in guardians if g.phone), None)
        if not phone and st.user_id:
            st_user = db.get(User, st.user_id)
            phone = st_user.phone if st_user else None
        if phone:
            due_contacts.append(
                {
                    "student_name": st.full_name,
                    "parent_phone": phone,
                    "amount_inr": inv.balance_paise // 100,
                    "due_date": inv.due_date.isoformat(),
                    "whatsapp_text": f"Namaste, fee of Rs.{inv.balance_paise // 100} ({inv.period_label}) for {st.full_name} is due on {inv.due_date.isoformat()}. Please pay at your earliest convenience. - Ashwin Coaching Center",
                }
            )
    db.commit()
    return ok({"reminders_sent": sent, "due_contacts": due_contacts}, request)


@router.post("/fees/refund")
def refund_payment(
    payload: RefundPayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    pay = db.get(Payment, payload.payment_id)
    if not pay:
        raise AppError(404, "PAYMENT_NOT_FOUND", "Payment not found.")
    pay.status = "refunded"
    inv = db.get(FeeInvoice, pay.invoice_id)
    if inv:
        inv.paid_paise = max(0, inv.paid_paise - pay.amount_paise)
        inv.balance_paise = inv.total_paise - inv.paid_paise
        inv.status = "issued" if inv.paid_paise == 0 else "partially_paid"
    write_audit(db, action="fees.refunded", entity_type="payment", entity_id=pay.id, actor=ctx.user, actor_role=ctx.role_code, request=request, after_json={"reason": payload.reason})
    db.commit()
    return ok({"refunded": True, "payment_id": pay.id}, request)


# ---------------------------------------------------------------------------
# Module 15: Reports & Analytics Summary
# ---------------------------------------------------------------------------

@router.get("/reports/summary")
def reports_summary(
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "accountant")),
    db: Session = Depends(get_db),
):
    total_students = db.scalar(select(func.count(Student.id))) or 0
    active_students = db.scalar(select(func.count(Student.id)).where(Student.status == "active")) or 0
    total_att = db.scalar(select(func.count(StudentAttendance.id))) or 0
    present_att = db.scalar(select(func.count(StudentAttendance.id)).where(StudentAttendance.status.in_(["present", "late", "excused"]))) or 0
    att_pct = round((present_att / total_att) * 100, 1) if total_att > 0 else 100.0
    collected_paise = db.scalar(select(func.coalesce(func.sum(Payment.amount_paise), 0)).where(Payment.status == "captured")) or 0
    pending_paise = db.scalar(select(func.coalesce(func.sum(FeeInvoice.balance_paise), 0)).where(FeeInvoice.status.in_(["issued", "partially_paid", "overdue"]))) or 0
    total_hw = db.scalar(select(func.count(HomeworkAssignment.id))) or 0
    total_subs = db.scalar(select(func.count(HomeworkSubmission.id))) or 0
    total_exams = db.scalar(select(func.count(Exam.id))) or 0
    open_enquiries = db.scalar(select(func.count(Enquiry.id)).where(Enquiry.status.in_(["new", "pending_approval"]))) or 0

    return ok({
        "total_students": int(total_students),
        "active_students": int(active_students),
        "overall_attendance_pct": att_pct,
        "collected_paise": int(collected_paise),
        "pending_paise": int(pending_paise),
        "total_homework": int(total_hw),
        "total_submissions": int(total_subs),
        "total_exams": int(total_exams),
        "open_enquiries": int(open_enquiries),
    }, request)


# ---------------------------------------------------------------------------
# Module 16: Communication Directory & History
# ---------------------------------------------------------------------------

@router.get("/directory")
def communication_directory(
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "teacher")),
    db: Session = Depends(get_db),
):
    teachers = db.execute(select(StaffProfile, User).join(User, User.id == StaffProfile.user_id).where(StaffProfile.is_teacher.is_(True))).all()
    parents = db.scalars(select(Guardian).order_by(Guardian.full_name.asc()).limit(50)).all()
    students = db.execute(select(Student, User).outerjoin(User, User.id == Student.user_id).where(Student.status == "active").limit(50)).all()
    contacts = []
    for sp, u in teachers:
        contacts.append({"id": u.id, "name": u.full_name, "phone": u.phone, "role": "teacher", "subtitle": sp.designation})
    for g in parents:
        contacts.append({"id": g.id, "name": g.full_name, "phone": g.phone, "role": "parent", "subtitle": "Parent / Guardian"})
    for st, u in students:
        if u and u.phone:
            contacts.append({"id": st.id, "name": st.full_name, "phone": u.phone, "role": "student", "subtitle": st.grade_name})
    return ok(contacts, request)


@router.get("/communications")
def list_communications(
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "teacher")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(select(CommunicationLog).order_by(CommunicationLog.created_at.desc()).limit(50)).all()
    return ok([
        {
            "id": c.id,
            "recipient_name": c.recipient_name,
            "recipient_phone": c.recipient_phone,
            "recipient_role": c.recipient_role,
            "channel": c.channel,
            "message": c.message,
            "created_at": c.created_at.isoformat().replace("+00:00", "Z"),
        }
        for c in rows
    ], request)


@router.post("/communications", status_code=201)
def log_communication(
    payload: CommunicationCreatePayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "teacher")),
    db: Session = Depends(get_db),
):
    c = CommunicationLog(
        recipient_name=payload.recipient_name.strip(),
        recipient_phone=payload.recipient_phone.strip(),
        recipient_role=payload.recipient_role,
        channel=payload.channel,
        message=payload.message.strip(),
        sent_by_user_id=ctx.user.id,
    )
    db.add(c)
    db.commit()
    return ok({"id": c.id}, request)


# ---------------------------------------------------------------------------
# Module 17: Gallery & Toppers
# ---------------------------------------------------------------------------

@router.get("/gallery")
def list_gallery(
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "teacher", "student", "parent")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(select(GalleryItem).order_by(GalleryItem.created_at.desc())).all()
    return ok([
        {"id": g.id, "title": g.title, "category": g.category, "image_url": g.image_url, "caption": g.caption}
        for g in rows
    ], request)


@router.post("/gallery", status_code=201)
def create_gallery_item(
    payload: GalleryCreatePayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    clean_url = payload.image_url.strip()
    parsed = urlparse(clean_url)
    if parsed.scheme and parsed.scheme.lower() not in ("http", "https"):
        raise AppError(422, "INVALID_URL", "Image URL must be an http, https, or relative path.")
    if not parsed.scheme and not clean_url.startswith("/"):
        raise AppError(422, "INVALID_URL", "Image URL must be an http, https, or relative path.")
    g = GalleryItem(title=payload.title.strip(), category=payload.category, image_url=clean_url, caption=payload.caption.strip())
    db.add(g)
    db.commit()
    return ok({"id": g.id}, request)


@router.delete("/gallery/{item_id}")
def delete_gallery_item(
    item_id: str,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    g = db.get(GalleryItem, item_id)
    if g:
        db.delete(g)
        db.commit()
    return ok({"deleted": True}, request)


# ---------------------------------------------------------------------------
# Module 18: Academic Calendar & Events
# ---------------------------------------------------------------------------

@router.get("/events")
def list_events(
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "teacher", "student", "parent")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(select(AcademicEvent).order_by(AcademicEvent.event_date.asc())).all()
    return ok([
        {"id": e.id, "title": e.title, "event_type": e.event_type, "event_date": e.event_date.isoformat(), "description": e.description}
        for e in rows
    ], request)


@router.post("/events", status_code=201)
def create_event(
    payload: AcademicEventCreatePayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    e = AcademicEvent(title=payload.title.strip(), event_type=payload.event_type, event_date=payload.event_date, description=payload.description.strip())
    db.add(e)
    db.commit()
    return ok({"id": e.id}, request)


@router.delete("/events/{event_id}")
def delete_event(
    event_id: str,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    e = db.get(AcademicEvent, event_id)
    if e:
        db.delete(e)
        db.commit()
    return ok({"deleted": True}, request)


# ---------------------------------------------------------------------------
# Module 19: Admin & Access Control
# ---------------------------------------------------------------------------

@router.get("/users")
def list_all_users(
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        select(User, Role)
        .join(UserRole, UserRole.user_id == User.id)
        .join(Role, Role.id == UserRole.role_id)
        .order_by(User.created_at.desc())
        .limit(100)
    ).all()
    return ok([
        {"id": u.id, "full_name": u.full_name, "email": u.email, "phone": u.phone, "role_code": r.code, "role_name": r.name, "status": u.status}
        for u, r in rows
    ], request)


@router.patch("/users/{user_id}/status")
def update_user_access_status(
    user_id: str,
    payload: UserStatusPayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    u = db.get(User, user_id)
    if not u:
        raise AppError(404, "USER_NOT_FOUND", "User not found.")
    if u.id == ctx.user.id and payload.status != "active":
        raise AppError(400, "CANNOT_DEACTIVATE_SELF", "You cannot suspend or deactivate your own account.")
    target_is_owner = db.scalar(
        select(UserRole.id)
        .join(Role, Role.id == UserRole.role_id)
        .where(UserRole.user_id == u.id, UserRole.is_active.is_(True), Role.code == "owner")
    )
    if target_is_owner and ctx.role_code != "owner":
        raise AppError(403, "PERMISSION_DENIED", "Only an owner can modify another owner's status.")
    u.status = payload.status
    if payload.status != "active":
        now = datetime.now(UTC)
        for sess in db.scalars(select(AuthSession).where(AuthSession.user_id == u.id, AuthSession.revoked_at.is_(None))).all():
            sess.revoked_at = now
            sess.revoked_reason = f"account_{payload.status}"
    write_audit(db, action="user.access_updated", entity_type="user", entity_id=u.id, actor=ctx.user, actor_role=ctx.role_code, request=request, after_json={"status": payload.status})
    db.commit()
    return ok({"id": u.id, "status": u.status}, request)


@router.post("/users/create-admin", status_code=201)
def create_staff_or_admin_user(
    payload: CreateStaffUserPayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    clean_email = payload.email.strip().lower()
    if db.scalar(select(User.id).where(User.email == clean_email)):
        raise AppError(409, "EMAIL_EXISTS", "An account with this email already exists.")
    norm_phone = normalize_indian_phone(payload.phone)
    if not norm_phone:
        raise AppError(422, "INVALID_PHONE", "Enter a valid 10-digit mobile number.")
    role = db.scalar(select(Role).where(Role.code == payload.role_code))
    if not role:
        raise AppError(404, "ROLE_NOT_FOUND", "Role not found.")
    u = User(
        full_name=payload.full_name.strip(),
        email=clean_email,
        phone=norm_phone,
        password_hash=hash_password(payload.password),
        status="active",
    )
    db.add(u)
    db.flush()
    db.add(UserRole(user_id=u.id, role_id=role.id, is_active=True))
    write_audit(db, action="user.created_staff", entity_type="user", entity_id=u.id, actor=ctx.user, actor_role=ctx.role_code, request=request, after_json={"role": payload.role_code})
    db.commit()
    return ok({"id": u.id, "email": u.email, "role_code": payload.role_code}, request)


# ---------------------------------------------------------------------------
# Module 20: Institute Settings
# ---------------------------------------------------------------------------

@router.get("/settings")
def get_institute_settings(
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    inst = db.get(InstituteProfile, 1)
    if not inst:
        inst = InstituteProfile(id=1, name="Ashwin Coaching Center", short_code="ACC", support_phone="+919820000000")
        db.add(inst)
        db.commit()
    return ok({
        "name": inst.name,
        "short_code": inst.short_code,
        "support_phone": inst.support_phone,
        "email": inst.email,
        "address": inst.address,
        "attendance_mode": inst.attendance_mode,
        "timezone": inst.timezone,
        "currency": inst.currency,
    }, request)


@router.patch("/settings")
def update_institute_settings(
    payload: InstituteSettingsPayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    inst = db.get(InstituteProfile, 1)
    if not inst:
        inst = InstituteProfile(id=1, name="Ashwin Coaching Center", short_code="ACC", support_phone="+919820000000")
        db.add(inst)
        db.flush()
    if payload.name is not None:
        inst.name = payload.name.strip()
    if payload.support_phone is not None:
        inst.support_phone = payload.support_phone.strip()
    if payload.email is not None:
        inst.email = payload.email.strip() or None
    if payload.address is not None:
        inst.address = payload.address.strip()
    if payload.attendance_mode is not None:
        inst.attendance_mode = payload.attendance_mode
    write_audit(db, action="settings.updated", entity_type="institute_profile", entity_id="1", actor=ctx.user, actor_role=ctx.role_code, request=request)
    db.commit()
    return ok({"updated": True, "name": inst.name}, request)


class PtmSlotCreatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str = Field(min_length=3, max_length=150)
    ptm_date: date
    time_slot: str = Field(min_length=3, max_length=60)
    teacher_name: str = Field(min_length=2, max_length=150)


class PtmSlotBookPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    student_id: str


@router.get("/ptm/slots")
def list_ptm_slots(
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "teacher", "parent", "student")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(select(PtmSlot).order_by(PtmSlot.ptm_date.asc(), PtmSlot.time_slot.asc())).all()
    return ok(
        [
            {
                "id": s.id,
                "title": s.title,
                "ptm_date": s.ptm_date.isoformat(),
                "time_slot": s.time_slot,
                "teacher_name": s.teacher_name,
                "status": s.status,
                "booked_by_me": s.booked_by_user_id == ctx.user.id,
                "booked_student_id": s.booked_student_id,
            }
            for s in rows
        ],
        request,
    )


@router.post("/ptm/slots", status_code=201)
def create_ptm_slot(
    payload: PtmSlotCreatePayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "teacher")),
    db: Session = Depends(get_db),
):
    slot = PtmSlot(
        title=payload.title.strip(),
        ptm_date=payload.ptm_date,
        time_slot=payload.time_slot.strip(),
        teacher_name=payload.teacher_name.strip(),
        status="open",
    )
    db.add(slot)
    db.commit()
    return ok({"id": slot.id}, request)


@router.post("/ptm/slots/{slot_id}/book")
def book_ptm_slot(
    slot_id: str,
    payload: PtmSlotBookPayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("parent", "student")),
    db: Session = Depends(get_db),
):
    slot = db.get(PtmSlot, slot_id)
    if not slot:
        raise AppError(404, "SLOT_NOT_FOUND", "PTM slot not found.")
    student = db.get(Student, payload.student_id)
    if not student:
        raise AppError(404, "STUDENT_NOT_FOUND", "Student not found.")
    if ctx.role_code == "student" and student.user_id != ctx.user.id:
        raise AppError(403, "PERMISSION_DENIED", "You can only book PTM slots for yourself.")
    if ctx.role_code == "parent":
        allowed = {c["id"] for c in get_linked_children(db, ctx.user.id)}
        if student.id not in allowed:
            raise AppError(403, "CHILD_ACCESS_DENIED", "You can only book PTM slots for your linked children.")
    if slot.status == "booked":
        raise AppError(409, "SLOT_BOOKED", "This PTM slot is already booked.")
    slot.booked_by_user_id = ctx.user.id
    slot.booked_student_id = student.id
    slot.status = "booked"
    db.commit()
    return ok({"id": slot.id, "status": slot.status}, request)


@router.get("/admin/teacher-payroll")
def get_teacher_payroll(
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "accountant")),
    db: Session = Depends(get_db),
):
    teachers = db.execute(
        select(StaffProfile, User)
        .join(User, User.id == StaffProfile.user_id)
        .where(StaffProfile.status == "active")
        .order_by(User.full_name.asc())
    ).all()
    first_day = date.today().replace(day=1)
    items = []
    for t, u in teachers:
        att = db.scalars(
            select(TeacherAttendance).where(
                TeacherAttendance.teacher_staff_id == t.id,
                TeacherAttendance.attendance_date >= first_day,
            )
        ).all()
        present = sum(1 for a in att if a.status in ("present", "late"))
        absent = sum(1 for a in att if a.status == "absent")
        leave = sum(1 for a in att if a.status == "leave")
        base_paise = 2500000  # Rs. 25,000 standard monthly base
        deduction_paise = absent * 80000
        net_paise = max(0, base_paise - deduction_paise)
        items.append(
            {
                "teacher_staff_id": t.id,
                "full_name": u.full_name,
                "designation": t.designation,
                "present_days": present,
                "absent_days": absent,
                "leave_days": leave,
                "base_salary_paise": base_paise,
                "net_payable_paise": net_paise,
            }
        )
    return ok(items, request)


@router.get("/admin/backup/export")
def export_full_backup(
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    students = db.scalars(select(Student)).all()
    batches = db.scalars(select(Batch)).all()
    invoices = db.scalars(select(FeeInvoice)).all()
    payments = db.scalars(select(Payment)).all()
    exams = db.scalars(select(Exam)).all()
    events = db.scalars(select(AcademicEvent)).all()
    coupons = db.scalars(select(ReferralCoupon)).all()

    return ok(
        {
            "exported_at": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
            "counts": {
                "students": len(students),
                "batches": len(batches),
                "invoices": len(invoices),
                "payments": len(payments),
                "exams": len(exams),
                "events": len(events),
                "coupons": len(coupons),
            },
            "students": [{"id": s.id, "admission_number": s.admission_number, "full_name": s.full_name, "grade_name": s.grade_name, "status": s.status} for s in students],
            "batches": [{"id": b.id, "code": b.code, "name": b.name, "grade_name": b.grade_name} for b in batches],
            "invoices": [{"id": i.id, "invoice_number": i.invoice_number, "student_id": i.student_id, "total_paise": i.total_paise, "balance_paise": i.balance_paise, "status": i.status} for i in invoices],
            "payments": [{"id": p.id, "payment_reference": p.payment_reference, "amount_paise": p.amount_paise, "payment_mode": p.payment_mode, "status": p.status} for p in payments],
            "exams": [{"id": e.id, "title": e.title, "subject_name": e.subject_name, "exam_date": e.exam_date.isoformat()} for e in exams],
            "events": [{"id": ev.id, "title": ev.title, "event_type": ev.event_type, "event_date": ev.event_date.isoformat()} for ev in events],
            "coupons": [{"id": c.id, "code": c.code, "discount_percent": c.discount_percent, "used_count": c.used_count} for c in coupons],
        },
        request,
    )


class InstallmentPlanPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    student_id: str
    total_amount_paise: int = Field(ge=100)
    num_installments: int = Field(ge=2, le=6)
    first_due_date: date
    title_prefix: str = Field(default="Tuition Installment", min_length=2, max_length=60)


class SubstituteTeacherPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    substitute_teacher_name: str = Field(min_length=2, max_length=150)
    note: str = Field(default="", max_length=300)


class EnquiryFollowupPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    follow_up_date: date | None = None
    lead_tag: Literal["hot", "warm", "cold"] = "warm"
    follow_up_notes: str = Field(default="", max_length=500)


@router.post("/fees/create-installments", status_code=201)
def create_fee_installments(
    payload: InstallmentPlanPayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "accountant")),
    db: Session = Depends(get_db),
):
    from datetime import timedelta

    st = db.get(Student, payload.student_id)
    if not st:
        raise AppError(404, "STUDENT_NOT_FOUND", "Student not found.")

    per_inst = payload.total_amount_paise // payload.num_installments
    rem = payload.total_amount_paise - (per_inst * payload.num_installments)
    created_ids = []
    for idx in range(payload.num_installments):
        amt = per_inst + (rem if idx == 0 else 0)
        due = payload.first_due_date + timedelta(days=30 * idx)
        inv = FeeInvoice(
            invoice_number=f"INST-{new_uuid7().replace('-', '')[-8:].upper()}-{idx + 1}",
            student_id=st.id,
            period_label=f"{payload.title_prefix.strip()} ({idx + 1}/{payload.num_installments})",
            due_date=due,
            total_paise=amt,
            paid_paise=0,
            balance_paise=amt,
            status="issued",
        )
        db.add(inv)
        db.flush()
        created_ids.append(inv.id)
    write_audit(db, action="fees.installments_created", entity_type="student", entity_id=st.id, actor=ctx.user, actor_role=ctx.role_code, request=request)
    db.commit()
    return ok({"invoices_created": len(created_ids), "invoice_ids": created_ids}, request)


@router.get("/announcements/{announcement_id}/reads")
def get_announcement_reads(
    announcement_id: str,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        select(Notification, User)
        .join(User, User.id == Notification.user_id)
        .where(Notification.entity_id == announcement_id, Notification.entity_type == "announcement")
    ).all()
    total_sent = len(rows)
    readers = [{"name": u.full_name, "read_at": n.read_at.isoformat()} for n, u in rows if n.read_at is not None]
    return ok(
        {
            "announcement_id": announcement_id,
            "total_sent": total_sent,
            "read_count": len(readers),
            "unread_count": total_sent - len(readers),
            "readers": readers[:25],
        },
        request,
    )


@router.post("/timetable/{slot_id}/substitute")
def assign_substitute_teacher(
    slot_id: str,
    payload: SubstituteTeacherPayload,
    request: Request,
    background_tasks: BackgroundTasks,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    from app.services.notifications import dispatch_notifications, resolve_audience_users

    slot = db.get(TimetableSlot, slot_id)
    if not slot:
        raise AppError(404, "SLOT_NOT_FOUND", "Timetable slot not found.")

    recipients = resolve_audience_users(db, "batches", batch_ids=[slot.batch_id])
    msg = f"{slot.subject_name} ({slot.start_time.strftime('%H:%M')}) will be taken by substitute teacher {payload.substitute_teacher_name.strip()}."
    if payload.note.strip():
        msg = f"{msg} Note: {payload.note.strip()}"
    created = dispatch_notifications(
        db,
        title=f"Substitute Teacher: {slot.subject_name}",
        body=msg,
        category="timetable",
        severity="info",
        recipients=recipients,
        sender_id=ctx.user.id,
        sender_name=ctx.user.full_name,
        sender_role=ctx.role_code,
        batch_id=slot.batch_id,
        entity_type="timetable",
        entity_id=slot.id,
        background_tasks=background_tasks,
    )
    db.commit()
    return ok({"notified_count": len(created), "substitute_teacher": payload.substitute_teacher_name.strip()}, request)


@router.patch("/enquiries/{enquiry_id}/followup")
def update_enquiry_followup(
    enquiry_id: str,
    payload: EnquiryFollowupPayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "receptionist")),
    db: Session = Depends(get_db),
):
    enq = db.get(Enquiry, enquiry_id)
    if not enq:
        raise AppError(404, "ENQUIRY_NOT_FOUND", "Enquiry not found.")
    enq.follow_up_date = payload.follow_up_date
    enq.lead_tag = payload.lead_tag
    enq.follow_up_notes = payload.follow_up_notes.strip() or None
    db.commit()
    return ok({"id": enq.id, "lead_tag": enq.lead_tag, "follow_up_date": enq.follow_up_date.isoformat() if enq.follow_up_date else None}, request)


@router.get("/star-students")
def get_star_students(
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "teacher", "student", "parent")),
    db: Session = Depends(get_db),
):
    students = db.scalars(select(Student).where(Student.status == "active").limit(60)).all()
    scored = []
    for st in students:
        total_att = db.scalar(select(func.count(StudentAttendance.id)).where(StudentAttendance.student_id == st.id)) or 0
        present_att = (
            db.scalar(
                select(func.count(StudentAttendance.id)).where(
                    StudentAttendance.student_id == st.id,
                    StudentAttendance.status.in_(["present", "late"]),
                )
            )
            or 0
        )
        att_pct = (present_att / total_att) * 100 if total_att > 0 else 80.0
        hw_done = db.scalar(select(func.count(HomeworkSubmission.id)).where(HomeworkSubmission.student_id == st.id)) or 0
        quiz_avg = db.scalar(select(func.avg(QuizAttempt.score * 100.0 / func.nullif(QuizAttempt.total_questions, 0))).where(QuizAttempt.student_id == st.id)) or 0
        points = round(att_pct * 0.5 + float(hw_done) * 10 + float(quiz_avg) * 0.4, 1)
        batch = db.get(Batch, st.batch_id) if st.batch_id else None
        scored.append(
            {
                "student_id": st.id,
                "full_name": st.full_name,
                "admission_number": st.admission_number,
                "batch_name": batch.name if batch else st.grade_name,
                "points": points,
                "attendance_pct": round(att_pct, 1),
            }
        )
    scored.sort(key=lambda x: x["points"], reverse=True)
    return ok(scored[:5], request)


@router.get("/faculty-ratings")
def list_faculty_ratings_admin(
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(select(FacultyRating).order_by(FacultyRating.created_at.desc()).limit(50)).all()
    return ok(
        [
            {
                "id": r.id,
                "teacher_name": r.teacher_name,
                "subject_name": r.subject_name,
                "rating": r.rating,
                "feedback": r.feedback,
                "created_at": r.created_at.isoformat().replace("+00:00", "Z"),
            }
            for r in rows
        ],
        request,
    )


class AdminAiChatPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    message: str = Field(min_length=1, max_length=2000)
    history: list[dict[str, str]] = Field(default_factory=list, max_length=12)


@router.post("/ai-assistant/chat")
def admin_ai_assistant_chat(
    payload: AdminAiChatPayload,
    request: Request,
    _: None = Depends(rate_limit("ai_admin", 30, 300)),
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    from app.services.ai_assistant import generate_admin_ai_reply

    result = generate_admin_ai_reply(db, payload.message, history=payload.history)
    return ok(result, request)
