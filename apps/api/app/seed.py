from __future__ import annotations

from datetime import UTC, date, datetime, time, timedelta

from sqlalchemy import insert, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import (
    Announcement,
    AppVersion,
    Batch,
    BatchSubject,
    Enquiry,
    Exam,
    ExamResult,
    FeeInvoice,
    Guardian,
    HomeworkAssignment,
    HomeworkSubmission,
    InstituteProfile,
    LeaveRequest,
    Notification,
    Payment,
    Permission,
    Role,
    RolePermission,
    StaffProfile,
    Student,
    StudentAttendance,
    StudentGuardian,
    TimetableSlot,
    User,
    UserRole,
)

PERMISSIONS = [
    ("dashboard:view", "dashboard", "View role dashboard"),
    ("students:read", "students", "View students"),
    ("students:write", "students", "Manage students"),
    ("staff:read", "staff", "View staff"),
    ("attendance:mark", "attendance", "Mark attendance"),
    ("attendance:read", "attendance", "View attendance"),
    ("fees:read", "fees", "View fees"),
    ("fees:collect", "fees", "Collect offline fees"),
    ("fees:pay", "fees", "Pay fees online"),
    ("exams:manage", "exams", "Manage exams"),
    ("exams:read", "exams", "View exams"),
    ("homework:manage", "homework", "Manage homework"),
    ("homework:submit", "homework", "Submit homework"),
    ("notifications:read", "notifications", "Read notifications"),
]

ROLES = [
    ("owner", "Owner", "ALL", "Full institute control", [p[0] for p in PERMISSIONS]),
    ("admin", "Admin", "ALL", "Institute operations & administration", [p[0] for p in PERMISSIONS]),
    ("accountant", "Accountant", "ALL", "Fees, collections & receipts", ["dashboard:view", "fees:read", "fees:collect", "notifications:read"]),
    ("receptionist", "Receptionist", "ALL", "Enquiries, admissions & counter fees", ["dashboard:view", "students:read", "fees:read", "fees:collect", "notifications:read"]),
    ("teacher", "Teacher", "ASSIGNED_BATCH", "Assigned classes, attendance, homework & marks", ["dashboard:view", "students:read", "attendance:mark", "attendance:read", "exams:manage", "exams:read", "homework:manage", "notifications:read"]),
    ("student", "Student", "SELF", "Own classes, attendance, homework, results & fees", ["dashboard:view", "attendance:read", "exams:read", "homework:submit", "fees:read", "fees:pay", "notifications:read"]),
    ("parent", "Parent", "LINKED_CHILDREN", "Linked children tracking & online fee payment", ["dashboard:view", "attendance:read", "exams:read", "fees:read", "fees:pay", "notifications:read"]),
]


def bootstrap_neon(db: Session) -> None:
    """Fast, batched, idempotent bootstrap for roles, permissions, config & dev records."""
    settings = get_settings()

    if not db.get(InstituteProfile, 1):
        db.add(
            InstituteProfile(
                id=1,
                name="Ashwin Coaching Center",
                short_code="ACC",
                support_phone="+919820000000",
                email="office@ashwincoaching.in",
                address="2nd Floor, Vidya Bhavan, MG Road, Pune",
            )
        )

    if not db.scalar(select(AppVersion).where(AppVersion.platform == "android")):
        db.add(AppVersion(platform="android", min_supported_version="1.0.0", latest_version="1.0.0", force_update=False))

    # Batch load existing permissions, roles, and role_permissions (3 queries total!)
    perm_map = {p.code: p for p in db.scalars(select(Permission)).all()}
    new_perms = [
        Permission(code=code, module=module, description=desc)
        for code, module, desc in PERMISSIONS
        if code not in perm_map
    ]
    if new_perms:
        db.add_all(new_perms)
        db.flush()
        for p in new_perms:
            perm_map[p.code] = p

    role_map = {r.code: r for r in db.scalars(select(Role)).all()}
    new_roles = [
        Role(code=code, name=name, data_scope=scope, description=desc)
        for code, name, scope, desc, _ in ROLES
        if code not in role_map
    ]
    if new_roles:
        db.add_all(new_roles)
        db.flush()
        for r in new_roles:
            role_map[r.code] = r

    existing_rp = {(rp.role_id, rp.permission_id) for rp in db.scalars(select(RolePermission)).all()}
    new_rps = []
    for code, _name, _scope, _desc, p_codes in ROLES:
        rid = role_map[code].id
        for pc in p_codes:
            pid = perm_map[pc].id
            if (rid, pid) not in existing_rp:
                new_rps.append({"role_id": rid, "permission_id": pid})
    if new_rps:
        # Single multi-row INSERT avoids pg8000 executemany stall over Neon PgBouncer
        db.execute(insert(RolePermission).values(new_rps))

    if not (settings.is_dev and settings.seed_dev_data):
        db.commit()
        return

    if db.scalar(select(User.id).where(User.phone == "+919820010001")):
        db.commit()
        return

    owner = User(phone="+919820010001", full_name="Ashwin Deshmukh", email="owner@ashwincoaching.in", status="active")
    admin = User(phone="+919820010002", full_name="Priya Nair", email="admin@ashwincoaching.in", status="active")
    teacher_u = User(phone="+919820010005", full_name="Dr. Vikram Rao", email="vikram@ashwincoaching.in", status="active")
    student_u = User(phone="+919820010006", full_name="Aarav Sharma", email="aarav@ashwincoaching.in", status="active")
    parent_u = User(phone="+919820010007", full_name="Meera Sharma", email="meera@ashwincoaching.in", status="active")
    db.add_all([owner, admin, teacher_u, student_u, parent_u])
    db.flush()

    db.add_all([
        UserRole(user_id=owner.id, role_id=role_map["owner"].id, is_active=True),
        UserRole(user_id=admin.id, role_id=role_map["admin"].id, is_active=True),
        UserRole(user_id=teacher_u.id, role_id=role_map["teacher"].id, is_active=True),
        UserRole(user_id=student_u.id, role_id=role_map["student"].id, is_active=True),
        UserRole(user_id=parent_u.id, role_id=role_map["parent"].id, is_active=True),
    ])

    teacher = StaffProfile(user_id=teacher_u.id, employee_code="EMP-001", designation="Senior Physics Faculty", is_teacher=True)
    db.add(teacher)
    db.flush()

    b10 = Batch(code="10-CBSE-A", name="Class 10 CBSE Evening A", grade_name="Class 10", batch_type="school_tuition", primary_teacher_id=teacher.id)
    b12 = Batch(code="12-JEE-M", name="Class 12 JEE Morning", grade_name="Class 12", batch_type="competitive", primary_teacher_id=teacher.id)
    db.add_all([b10, b12])
    db.flush()

    today = date.today()
    dow = today.isoweekday()
    s1 = Student(user_id=student_u.id, admission_number="ACC-2026-0001", full_name="Aarav Sharma", grade_name="Class 10", batch_id=b10.id, admission_date=today - timedelta(days=45))
    s2 = Student(admission_number="ACC-2026-0002", full_name="Diya Sharma", grade_name="Class 12", batch_id=b12.id, admission_date=today - timedelta(days=30))
    s3 = Student(admission_number="ACC-2026-0003", full_name="Rohan Patil", grade_name="Class 10", batch_id=b10.id, admission_date=today - timedelta(days=5))
    guardian = Guardian(user_id=parent_u.id, full_name="Meera Sharma", phone="+919820010007")
    ex1 = Exam(batch_id=b10.id, title="Unit Test 3", subject_name="Physics", exam_date=today + timedelta(days=5), max_marks=50, status="scheduled")
    ex2 = Exam(batch_id=b10.id, title="Unit Test 2", subject_name="Mathematics", exam_date=today - timedelta(days=8), max_marks=50, status="published")
    hw = HomeworkAssignment(batch_id=b10.id, subject_name="Physics", title="Light Reflection & Refraction Numericals", due_date=today + timedelta(days=2), status="published")

    db.add_all([
        BatchSubject(batch_id=b10.id, subject_name="Physics", teacher_staff_id=teacher.id),
        BatchSubject(batch_id=b10.id, subject_name="Mathematics", teacher_staff_id=teacher.id),
        BatchSubject(batch_id=b12.id, subject_name="Physics", teacher_staff_id=teacher.id),
        TimetableSlot(batch_id=b10.id, subject_name="Physics", teacher_staff_id=teacher.id, room_name="Hall A", day_of_week=dow, start_time=time(16, 30), end_time=time(17, 30)),
        TimetableSlot(batch_id=b10.id, subject_name="Mathematics", teacher_staff_id=teacher.id, room_name="Hall A", day_of_week=dow, start_time=time(17, 45), end_time=time(18, 45)),
        TimetableSlot(batch_id=b12.id, subject_name="Physics", teacher_staff_id=teacher.id, room_name="Lab 1", day_of_week=dow, start_time=time(7, 30), end_time=time(9, 0)),
        s1, s2, s3, guardian, ex1, ex2, hw,
        Enquiry(student_name="Kabir Verma", phone="+919820099999", target_grade="Class 9", status="new"),
        Announcement(title="Winter Mock Test Schedule Released", body="Class 10 & 12 mock exams start next Monday. Arrive 15 minutes early with your ID card.", priority="important"),
    ])
    db.flush()

    inv1 = FeeInvoice(invoice_number="INV-2026-0001", student_id=s1.id, period_label="Q4 Tuition Fee", due_date=today + timedelta(days=7), total_paise=450000, paid_paise=0, balance_paise=450000, status="issued")
    inv2 = FeeInvoice(invoice_number="INV-2026-0002", student_id=s2.id, period_label="JEE Module Fee", due_date=today - timedelta(days=2), total_paise=850000, paid_paise=850000, balance_paise=0, status="paid")
    inv3 = FeeInvoice(invoice_number="INV-2026-0003", student_id=s3.id, period_label="Q4 Tuition Fee", due_date=today + timedelta(days=10), total_paise=450000, paid_paise=200000, balance_paise=250000, status="partially_paid")
    db.add_all([inv1, inv2, inv3])
    db.flush()

    att_rows = []
    for d_off in range(5):
        d = today - timedelta(days=d_off)
        att_rows.append(StudentAttendance(batch_id=b10.id, student_id=s1.id, attendance_date=d, status="present", marked_by=teacher_u.id))
        att_rows.append(StudentAttendance(batch_id=b10.id, student_id=s3.id, attendance_date=d, status="absent" if d_off == 0 else "present", marked_by=teacher_u.id))
        att_rows.append(StudentAttendance(batch_id=b12.id, student_id=s2.id, attendance_date=d, status="present" if d_off != 2 else "late", marked_by=teacher_u.id))

    db.add_all([
        StudentGuardian(student_id=s1.id, guardian_id=guardian.id, relationship="mother"),
        StudentGuardian(student_id=s2.id, guardian_id=guardian.id, relationship="mother"),
        *att_rows,
        Payment(payment_reference="PAY-2026-0001", student_id=s2.id, invoice_id=inv2.id, amount_paise=850000, payment_mode="online", status="captured", idempotency_key="seed-pay-1", paid_at=datetime.now(UTC) - timedelta(days=3)),
        Payment(payment_reference="PAY-2026-0002", student_id=s3.id, invoice_id=inv3.id, amount_paise=200000, payment_mode="cash", status="captured", idempotency_key="seed-pay-2", paid_at=datetime.now(UTC) - timedelta(days=1)),
        ExamResult(exam_id=ex2.id, student_id=s1.id, marks_obtained=46, is_absent=False),
        HomeworkSubmission(homework_id=hw.id, student_id=s3.id, status="submitted"),
        LeaveRequest(applicant_user_id=parent_u.id, student_id=s1.id, from_date=today + timedelta(days=4), to_date=today + timedelta(days=4), reason="Family function", status="pending"),
        Notification(user_id=owner.id, title="Welcome to Ashwin Coaching Center", body="Connected live to Neon PostgreSQL 16 with Mobile OTP authentication.", category="system", severity="success"),
        Notification(user_id=teacher_u.id, title="Welcome to Ashwin Coaching Center", body="Connected live to Neon PostgreSQL 16 with Mobile OTP authentication.", category="system", severity="success"),
        Notification(user_id=student_u.id, title="Welcome to Ashwin Coaching Center", body="Connected live to Neon PostgreSQL 16 with Mobile OTP authentication.", category="system", severity="success"),
        Notification(user_id=parent_u.id, title="Fee Reminder: Q4 Tuition", body="Aarav Sharma has ₹4,500 due in 7 days. Pay securely via UPI/Razorpay.", category="fee_reminder", severity="warning", entity_type="invoice", entity_id=inv1.id, student_id=s1.id),
    ])

    db.commit()
