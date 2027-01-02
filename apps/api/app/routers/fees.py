from __future__ import annotations

import base64
import hashlib
import hmac
import json
import urllib.error
import urllib.request
from datetime import UTC, date, datetime, timedelta
from typing import Literal

import jwt
from fastapi import APIRouter, BackgroundTasks, Depends, Header, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.core.deps import AuthContext, get_auth_context, get_linked_children, require_roles, write_audit
from app.core.exceptions import AppError
from app.core.ids import new_uuid7
from app.core.responses import ok
from app.services.pdf_receipt import build_receipt_pdf
from app.models import (
    Batch,
    FeeInvoice,
    Guardian,
    IdempotencyKey,
    InstituteProfile,
    Notification,
    Payment,
    Receipt,
    ReferralCoupon,
    Student,
    StudentGuardian,
)

router = APIRouter(tags=["Phase 8 — Fees & Payments"])


class InvoiceCreatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    student_id: str
    period_label: str = Field(min_length=2, max_length=60)
    due_date: date
    total_paise: int = Field(gt=0, le=50_000_000)


class OfflinePaymentPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    student_id: str
    invoice_id: str
    amount_paise: int = Field(gt=0, le=50_000_000)
    payment_mode: Literal["cash", "upi_manual", "cheque", "bank_transfer"] = "cash"
    client_mutation_id: str = Field(min_length=6, max_length=120)


class OnlineOrderCreatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    student_id: str
    invoice_id: str
    amount_paise: int = Field(gt=0, le=50_000_000)
    client_mutation_id: str = Field(min_length=6, max_length=120)


class OnlineOrderVerifyPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    provider_order_id: str = Field(min_length=4, max_length=120)
    provider_payment_id: str = Field(min_length=4, max_length=120)
    provider_signature: str = Field(min_length=8, max_length=255)


def _assert_fee_access(db: Session, ctx: AuthContext, student_id: str) -> Student:
    student = db.get(Student, student_id)
    if not student:
        raise AppError(404, "STUDENT_NOT_FOUND", "Student not found.")

    if ctx.role_code in ("owner", "admin", "accountant", "receptionist"):
        return student
    if ctx.role_code == "student":
        if student.user_id != ctx.user.id:
            raise AppError(403, "PERMISSION_DENIED", "You can only view your own fee records.")
        return student
    if ctx.role_code == "parent":
        allowed = {c["id"] for c in get_linked_children(db, ctx.user.id)}
        if student.id not in allowed:
            raise AppError(403, "CHILD_ACCESS_DENIED", "You can only access linked children's fee records.")
        return student
    raise AppError(403, "PERMISSION_DENIED", "Not authorized to access fee records.")


def _next_code(db: Session, model_cls, col_attr, prefix: str) -> str:
    year = date.today().year
    cnt = (db.scalar(select(func.count(model_cls.id))) or 0) + 1
    candidate = f"{prefix}-{year}-{cnt:04d}"
    while db.scalar(select(model_cls.id).where(col_attr == candidate)):
        cnt += 1
        candidate = f"{prefix}-{year}-{cnt:04d}"
    return candidate


def _issue_receipt_and_apply_invoice(
    db: Session,
    *,
    payment: Payment,
    invoice: FeeInvoice,
    student: Student,
    apply_invoice_update: bool = True,
) -> Receipt:
    if apply_invoice_update:
        invoice.paid_paise += payment.amount_paise
        invoice.balance_paise = max(0, invoice.total_paise - invoice.paid_paise)
        invoice.status = "paid" if invoice.balance_paise == 0 else "partially_paid"
        invoice.version += 1

    inst = db.get(InstituteProfile, 1)
    batch = db.get(Batch, student.batch_id) if student.batch_id else None
    receipt_no = _next_code(db, Receipt, Receipt.receipt_number, "RCP")

    receipt = Receipt(
        receipt_number=receipt_no,
        payment_id=payment.id,
        student_id=student.id,
        amount_paise=payment.amount_paise,
        payment_mode=payment.payment_mode,
        status="issued",
        snapshot_json={
            "institute_name": inst.name if inst else "Ashwin Coaching Center",
            "institute_phone": inst.support_phone if inst else "+919820000000",
            "student_name": student.full_name,
            "admission_number": student.admission_number,
            "grade_name": student.grade_name,
            "batch_name": batch.name if batch else "Unassigned",
            "invoice_number": invoice.invoice_number,
            "period_label": invoice.period_label,
            "payment_reference": payment.payment_reference,
            "payment_mode": payment.payment_mode,
            "amount_paise": payment.amount_paise,
        },
        issued_at=datetime.now(UTC),
    )
    db.add(receipt)

    # Notify linked parents & student
    parent_user_ids = list(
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
    notify_ids = set(parent_user_ids)
    if student.user_id:
        notify_ids.add(student.user_id)

    for uid in notify_ids:
        if uid:
            db.add(
                Notification(
                    user_id=uid,
                    title=f"Payment Confirmed ({receipt_no})",
                    body=f"Received ₹{payment.amount_paise / 100:,.2f} for {student.full_name} ({invoice.period_label}).",
                    category="payment_confirmed",
                    severity="success",
                    entity_type="receipt",
                    entity_id=receipt.id,
                    student_id=student.id,
                )
            )
    return receipt


@router.get("/api/v1/fees/student/{student_id}")
def get_student_fees(
    student_id: str,
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    student = _assert_fee_access(db, ctx, student_id)
    invoices = db.scalars(
        select(FeeInvoice).where(FeeInvoice.student_id == student.id).order_by(FeeInvoice.due_date.asc())
    ).all()
    payments = db.scalars(
        select(Payment)
        .where(Payment.student_id == student.id, Payment.status == "captured")
        .order_by(Payment.paid_at.desc())
    ).all()
    receipts = db.scalars(select(Receipt).where(Receipt.student_id == student.id)).all()
    receipt_by_pay = {r.payment_id: r for r in receipts}

    pending_total = sum(i.balance_paise for i in invoices if i.status in ("issued", "partially_paid", "overdue"))
    paid_total = sum(p.amount_paise for p in payments)

    return ok(
        {
            "student_id": student.id,
            "full_name": student.full_name,
            "admission_number": student.admission_number,
            "pending_total_paise": int(pending_total),
            "paid_total_paise": int(paid_total),
            "invoices": [
                {
                    "id": inv.id,
                    "invoice_number": inv.invoice_number,
                    "period_label": inv.period_label,
                    "due_date": inv.due_date.isoformat(),
                    "total_paise": inv.total_paise,
                    "paid_paise": inv.paid_paise,
                    "balance_paise": inv.balance_paise,
                    "status": inv.status,
                }
                for inv in invoices
            ],
            "payments": [
                {
                    "id": p.id,
                    "payment_reference": p.payment_reference,
                    "amount_paise": p.amount_paise,
                    "payment_mode": p.payment_mode,
                    "status": p.status,
                    "paid_at": p.paid_at.isoformat().replace("+00:00", "Z"),
                    "receipt_id": receipt_by_pay[p.id].id if p.id in receipt_by_pay else None,
                    "receipt_number": receipt_by_pay[p.id].receipt_number if p.id in receipt_by_pay else None,
                }
                for p in payments
            ],
        },
        request,
    )


@router.post("/api/v1/fees/invoices", status_code=201)
def create_invoice(
    payload: InvoiceCreatePayload,
    request: Request,
    background_tasks: BackgroundTasks,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "accountant")),
    db: Session = Depends(get_db),
):
    from app.models import Guardian, StudentGuardian
    from app.services.notifications import dispatch_notifications

    student = db.get(Student, payload.student_id)
    if not student:
        raise AppError(404, "STUDENT_NOT_FOUND", "Student not found.")

    inv = FeeInvoice(
        invoice_number=_next_code(db, FeeInvoice, FeeInvoice.invoice_number, "INV"),
        student_id=student.id,
        period_label=payload.period_label.strip(),
        due_date=payload.due_date,
        total_paise=payload.total_paise,
        paid_paise=0,
        balance_paise=payload.total_paise,
        status="issued",
    )
    db.add(inv)
    db.flush()
    recipients: list[tuple[str, str, str | None]] = []
    if student.user_id:
        recipients.append((student.user_id, "student", student.id))
    for link in db.scalars(select(StudentGuardian).where(StudentGuardian.student_id == student.id)).all():
        g = db.get(Guardian, link.guardian_id)
        if g and g.user_id:
            recipients.append((g.user_id, "parent", student.id))
    dispatch_notifications(
        db,
        title=f"Fee Invoice Issued: {inv.period_label}",
        body=f"₹{inv.total_paise // 100:,} due by {inv.due_date.isoformat()} for {student.full_name}.",
        category="fee_reminder",
        severity="warning",
        recipients=recipients,
        sender_id=ctx.user.id,
        sender_name=ctx.user.full_name,
        sender_role=ctx.role_code,
        batch_id=student.batch_id,
        entity_type="invoice",
        entity_id=inv.id,
        background_tasks=background_tasks,
    )
    write_audit(db, action="fee.invoice_created", entity_type="fee_invoice", entity_id=inv.id, actor=ctx.user, actor_role=ctx.role_code, request=request, after_json={"invoice_number": inv.invoice_number, "total_paise": inv.total_paise})
    db.commit()
    return ok(
        {
            "id": inv.id,
            "invoice_number": inv.invoice_number,
            "period_label": inv.period_label,
            "due_date": inv.due_date.isoformat(),
            "total_paise": inv.total_paise,
            "paid_paise": inv.paid_paise,
            "balance_paise": inv.balance_paise,
            "status": inv.status,
        },
        request,
    )


@router.post("/api/v1/fees/payments/offline", status_code=201)
def collect_offline_payment(
    payload: OfflinePaymentPayload,
    request: Request,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    ctx: AuthContext = Depends(require_roles("owner", "admin", "accountant", "receptionist")),
    db: Session = Depends(get_db),
):
    idem_key = idempotency_key or payload.client_mutation_id
    existing_idem = db.scalar(select(IdempotencyKey).where(IdempotencyKey.key == idem_key))
    if existing_idem:
        return ok(existing_idem.response_json, request)

    student = db.get(Student, payload.student_id)
    invoice = db.scalar(select(FeeInvoice).where(FeeInvoice.id == payload.invoice_id).with_for_update())
    if not student or not invoice or invoice.student_id != student.id:
        raise AppError(404, "INVOICE_NOT_FOUND", "Invoice not found for this student.")
    if payload.amount_paise > invoice.balance_paise:
        raise AppError(400, "AMOUNT_EXCEEDS_BALANCE", f"Amount exceeds remaining balance of ₹{invoice.balance_paise / 100:,.2f}.")

    expected_version = invoice.version
    updated_inv = db.execute(
        update(FeeInvoice)
        .where(
            FeeInvoice.id == invoice.id,
            FeeInvoice.version == expected_version,
            FeeInvoice.balance_paise >= payload.amount_paise,
        )
        .values(
            paid_paise=FeeInvoice.paid_paise + payload.amount_paise,
            balance_paise=FeeInvoice.balance_paise - payload.amount_paise,
            version=expected_version + 1,
        )
    )
    if updated_inv.rowcount == 0:
        raise AppError(409, "CONCURRENT_PAYMENT_CONFLICT", "Invoice balance changed concurrently. Please retry.")
    db.refresh(invoice)
    invoice.status = "paid" if invoice.balance_paise == 0 else "partially_paid"

    pay = Payment(
        payment_reference=_next_code(db, Payment, Payment.payment_reference, "PAY"),
        student_id=student.id,
        invoice_id=invoice.id,
        amount_paise=payload.amount_paise,
        payment_mode=payload.payment_mode,
        status="captured",
        idempotency_key=idem_key,
        paid_at=datetime.now(UTC),
    )
    db.add(pay)
    db.flush()

    # Balance and paid_paise were already atomically updated above; issue receipt & notify.
    receipt = _issue_receipt_and_apply_invoice(
        db,
        payment=pay,
        invoice=invoice,
        student=student,
        apply_invoice_update=False,
    )
    db.flush()

    res_payload = {
        "payment_id": pay.id,
        "payment_reference": pay.payment_reference,
        "receipt_id": receipt.id,
        "receipt_number": receipt.receipt_number,
        "amount_paise": pay.amount_paise,
        "invoice_balance_paise": invoice.balance_paise,
        "invoice_status": invoice.status,
    }
    db.add(IdempotencyKey(key=idem_key, user_id=ctx.user.id, endpoint="/api/v1/fees/payments/offline", response_json=res_payload))
    write_audit(db, action="fee.offline_payment_collected", entity_type="payment", entity_id=pay.id, actor=ctx.user, actor_role=ctx.role_code, request=request, after_json=res_payload)
    db.commit()
    return ok(res_payload, request)


@router.post("/api/v1/fees/payments/online-orders")
def create_online_order(
    payload: OnlineOrderCreatePayload,
    request: Request,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    student = _assert_fee_access(db, ctx, payload.student_id)
    idem_key = idempotency_key or payload.client_mutation_id
    existing_idem = db.scalar(select(IdempotencyKey).where(IdempotencyKey.key == idem_key))
    if existing_idem:
        return ok(existing_idem.response_json, request)

    invoice = db.get(FeeInvoice, payload.invoice_id)
    if not invoice or invoice.student_id != student.id:
        raise AppError(404, "INVOICE_NOT_FOUND", "Invoice not found.")
    if payload.amount_paise > invoice.balance_paise:
        raise AppError(400, "AMOUNT_EXCEEDS_BALANCE", "Amount exceeds remaining invoice balance.")

    settings = get_settings()
    pay_ref = _next_code(db, Payment, Payment.payment_reference, "PAY")

    if settings.razorpay_enabled:
        auth_bytes = f"{settings.razorpay_key_id}:{settings.razorpay_key_secret}".encode("utf-8")
        req = urllib.request.Request(
            "https://api.razorpay.com/v1/orders",
            data=json.dumps(
                {"amount": payload.amount_paise, "currency": "INR", "receipt": pay_ref}
            ).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Basic {base64.b64encode(auth_bytes).decode('ascii')}",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                rzp_order = json.loads(resp.read().decode("utf-8"))
            provider_order_id = rzp_order["id"]
        except (urllib.error.URLError, TimeoutError, KeyError, json.JSONDecodeError) as exc:
            raise AppError(502, "PAYMENT_GATEWAY_ERROR", "Unable to create payment order with gateway right now.") from exc
        mode = "live_or_rzp_test"
        key_id = settings.razorpay_key_id
    elif settings.is_dev:
        provider_order_id = f"order_dev_{new_uuid7()[:12]}"
        mode = "dev_sandbox"
        key_id = "rzp_test_dev_sandbox"
    else:
        raise AppError(503, "PAYMENT_GATEWAY_UNCONFIGURED", "Razorpay credentials are not configured on the server.")

    pay = Payment(
        payment_reference=pay_ref,
        student_id=student.id,
        invoice_id=invoice.id,
        amount_paise=payload.amount_paise,
        payment_mode="online",
        status="initiated",
        provider_order_id=provider_order_id,
        idempotency_key=idem_key,
    )
    db.add(pay)
    db.flush()

    res_payload: dict = {
        "payment_id": pay.id,
        "payment_reference": pay.payment_reference,
        "provider": "razorpay",
        "mode": mode,
        "provider_order_id": provider_order_id,
        "key_id": key_id,
        "amount_paise": payload.amount_paise,
        "currency": "INR",
    }
    if mode == "dev_sandbox":
        # Sign dev sandbox token server-side so verification still tests real HMAC checking
        dev_pay_id = f"pay_dev_{new_uuid7()[:10]}"
        sig = hmac.new(
            settings.jwt_secret_key.encode("utf-8"),
            f"{provider_order_id}|{dev_pay_id}".encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()
        res_payload["dev_sandbox_payment_id"] = dev_pay_id
        res_payload["dev_sandbox_signature"] = sig

    db.add(IdempotencyKey(key=idem_key, user_id=ctx.user.id, endpoint="/api/v1/fees/payments/online-orders", response_json=res_payload))
    db.commit()
    return ok(res_payload, request)


@router.post("/api/v1/fees/payments/online-orders/verify")
def verify_online_order(
    payload: OnlineOrderVerifyPayload,
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    pay = db.scalar(select(Payment).where(Payment.provider_order_id == payload.provider_order_id))
    if not pay:
        raise AppError(404, "ORDER_NOT_FOUND", "Payment order not found.")
    student = _assert_fee_access(db, ctx, pay.student_id)

    if pay.status == "captured":
        existing_receipt = db.scalar(select(Receipt).where(Receipt.payment_id == pay.id))
        return ok(
            {
                "verified": True,
                "payment_id": pay.id,
                "receipt_id": existing_receipt.id if existing_receipt else None,
                "receipt_number": existing_receipt.receipt_number if existing_receipt else None,
            },
            request,
        )

    settings = get_settings()
    secret = settings.razorpay_key_secret if settings.razorpay_enabled else settings.jwt_secret_key
    expected_sig = hmac.new(
        secret.encode("utf-8"),
        f"{payload.provider_order_id}|{payload.provider_payment_id}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()

    if not hmac.compare_digest(expected_sig, payload.provider_signature):
        raise AppError(400, "INVALID_PAYMENT_SIGNATURE", "Payment signature verification failed.")

    invoice = db.get(FeeInvoice, pay.invoice_id) if pay.invoice_id else None
    if not invoice:
        raise AppError(404, "INVOICE_NOT_FOUND", "Linked invoice missing.")

    now = datetime.now(UTC)
    claim = db.execute(
        update(Payment)
        .where(Payment.id == pay.id, Payment.status != "captured")
        .values(status="captured", provider_payment_id=payload.provider_payment_id, paid_at=now)
    )
    if claim.rowcount == 0:
        existing_receipt = db.scalar(select(Receipt).where(Receipt.payment_id == pay.id))
        return ok(
            {
                "verified": True,
                "payment_id": pay.id,
                "receipt_id": existing_receipt.id if existing_receipt else None,
                "receipt_number": existing_receipt.receipt_number if existing_receipt else None,
            },
            request,
        )
    db.refresh(pay)

    receipt = _issue_receipt_and_apply_invoice(db, payment=pay, invoice=invoice, student=student)
    write_audit(db, action="fee.online_payment_verified", entity_type="payment", entity_id=pay.id, actor=ctx.user, actor_role=ctx.role_code, request=request, after_json={"receipt_number": receipt.receipt_number, "amount_paise": pay.amount_paise})
    db.commit()

    return ok(
        {
            "verified": True,
            "payment_id": pay.id,
            "receipt_id": receipt.id,
            "receipt_number": receipt.receipt_number,
        },
        request,
    )


@router.post("/webhooks/v1/payments/razorpay")
async def razorpay_webhook(
    request: Request,
    x_razorpay_signature: str | None = Header(default=None),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    if not settings.razorpay_webhook_secret or not x_razorpay_signature:
        raise AppError(401, "WEBHOOK_SIGNATURE_MISSING", "Missing Razorpay webhook signature.")

    raw_body = await request.body()
    expected = hmac.new(
        settings.razorpay_webhook_secret.encode("utf-8"),
        raw_body,
        hashlib.sha256,
    ).hexdigest()
    if not hmac.compare_digest(expected, x_razorpay_signature):
        raise AppError(401, "WEBHOOK_SIGNATURE_INVALID", "Invalid Razorpay webhook signature.")

    try:
        event = json.loads(raw_body.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise AppError(400, "INVALID_WEBHOOK_PAYLOAD", "Invalid webhook JSON payload.") from exc
    if event.get("event") == "payment.captured":
        ent = event.get("payload", {}).get("payment", {}).get("entity", {})
        order_id = ent.get("order_id")
        payment_id = ent.get("id")
        pay = db.scalar(select(Payment).where(Payment.provider_order_id == order_id))
        if pay and pay.status != "captured":
            student = db.get(Student, pay.student_id)
            invoice = db.get(FeeInvoice, pay.invoice_id) if pay.invoice_id else None
            if student and invoice:
                claim = db.execute(
                    update(Payment)
                    .where(Payment.id == pay.id, Payment.status != "captured")
                    .values(status="captured", provider_payment_id=payment_id, paid_at=datetime.now(UTC))
                )
                if claim.rowcount == 1:
                    db.refresh(pay)
                    _issue_receipt_and_apply_invoice(db, payment=pay, invoice=invoice, student=student)
                    db.commit()

    return ok({"received": True}, request)


@router.get("/api/v1/fees/receipts/{receipt_id}")
def get_receipt(
    receipt_id: str,
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    receipt = db.get(Receipt, receipt_id)
    if not receipt:
        raise AppError(404, "RECEIPT_NOT_FOUND", "Receipt not found.")
    _assert_fee_access(db, ctx, receipt.student_id)
    return ok(
        {
            "id": receipt.id,
            "receipt_number": receipt.receipt_number,
            "amount_paise": receipt.amount_paise,
            "payment_mode": receipt.payment_mode,
            "status": receipt.status,
            "issued_at": receipt.issued_at.isoformat().replace("+00:00", "Z"),
            "snapshot": receipt.snapshot_json,
        },
        request,
    )


@router.get("/api/v1/fees/receipts/{receipt_id}/pdf-link")
def get_receipt_pdf_link(
    receipt_id: str,
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    receipt = db.get(Receipt, receipt_id)
    if not receipt:
        raise AppError(404, "RECEIPT_NOT_FOUND", "Receipt not found.")
    _assert_fee_access(db, ctx, receipt.student_id)
    settings = get_settings()
    token = jwt.encode(
        {
            "sub": receipt.id,
            "purpose": "receipt_pdf",
            "exp": datetime.now(UTC) + timedelta(minutes=15),
        },
        settings.jwt_secret_key,
        algorithm=settings.jwt_algorithm,
    )
    base_url = str(request.base_url).rstrip("/")
    return ok(
        {
            "receipt_id": receipt.id,
            "receipt_number": receipt.receipt_number,
            "pdf_url": f"{base_url}/api/v1/fees/receipts/{receipt.id}/pdf?token={token}",
        },
        request,
    )


@router.get("/api/v1/fees/receipts/{receipt_id}/pdf")
def download_receipt_pdf(
    receipt_id: str,
    request: Request,
    token: str | None = Query(default=None),
    authorization: str | None = Header(default=None),
    db: Session = Depends(get_db),
):
    receipt = db.get(Receipt, receipt_id)
    if not receipt:
        raise AppError(404, "RECEIPT_NOT_FOUND", "Receipt not found.")

    settings = get_settings()
    if token:
        try:
            payload = jwt.decode(token, settings.jwt_secret_key, algorithms=[settings.jwt_algorithm])
        except jwt.PyJWTError as exc:
            raise AppError(401, "INVALID_RECEIPT_TOKEN", "Receipt link expired or invalid.") from exc
        if payload.get("purpose") != "receipt_pdf" or payload.get("sub") != receipt_id:
            raise AppError(403, "FORBIDDEN", "Receipt token mismatch.")
    elif authorization and authorization.lower().startswith("bearer "):
        ctx = get_auth_context(authorization=authorization, db=db)
        _assert_fee_access(db, ctx, receipt.student_id)
    else:
        raise AppError(401, "AUTH_REQUIRED", "Authentication or receipt token required.")

    pdf_bytes = build_receipt_pdf(
        receipt_number=receipt.receipt_number,
        amount_paise=receipt.amount_paise,
        payment_mode=receipt.payment_mode,
        status=receipt.status,
        issued_at=receipt.issued_at.isoformat().replace("+00:00", "Z"),
        snapshot=receipt.snapshot_json or {},
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'inline; filename="{receipt.receipt_number}.pdf"'},
    )


@router.get("/api/v1/fees/reports/collection")
def get_collection_report(
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "accountant", "receptionist")),
    db: Session = Depends(get_db),
):
    online_total = (
        db.scalar(
            select(func.coalesce(func.sum(Payment.amount_paise), 0)).where(
                Payment.status == "captured", Payment.payment_mode == "online"
            )
        )
        or 0
    )
    offline_total = (
        db.scalar(
            select(func.coalesce(func.sum(Payment.amount_paise), 0)).where(
                Payment.status == "captured", Payment.payment_mode != "online"
            )
        )
        or 0
    )
    pending_dues = (
        db.scalar(
            select(func.coalesce(func.sum(FeeInvoice.balance_paise), 0)).where(
                FeeInvoice.status.in_(["issued", "partially_paid", "overdue"])
            )
        )
        or 0
    )
    recent_rows = db.execute(
        select(Payment, Student, Receipt)
        .join(Student, Student.id == Payment.student_id)
        .outerjoin(Receipt, Receipt.payment_id == Payment.id)
        .where(Payment.status == "captured")
        .order_by(Payment.paid_at.desc())
        .limit(15)
    ).all()

    return ok(
        {
            "online_total_paise": int(online_total),
            "offline_total_paise": int(offline_total),
            "total_collected_paise": int(online_total + offline_total),
            "pending_dues_paise": int(pending_dues),
            "recent_payments": [
                {
                    "id": p.id,
                    "payment_reference": p.payment_reference,
                    "student_id": st.id,
                    "student_name": st.full_name,
                    "amount_paise": p.amount_paise,
                    "payment_mode": p.payment_mode,
                    "receipt_id": r.id if r else None,
                    "receipt_number": r.receipt_number if r else None,
                    "paid_at": p.paid_at.isoformat().replace("+00:00", "Z"),
                }
                for p, st, r in recent_rows
            ],
        },
        request,
    )


class CouponCreatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    code: str = Field(min_length=3, max_length=24)
    discount_percent: int = Field(ge=1, le=90)
    max_discount_paise: int = Field(default=100000, ge=100)


class ApplyCouponPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    invoice_id: str
    code: str = Field(min_length=3, max_length=24)


@router.get("/admin/coupons")
def list_coupons(
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "accountant")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(select(ReferralCoupon).order_by(ReferralCoupon.created_at.desc()).limit(50)).all()
    return ok(
        [
            {
                "id": c.id,
                "code": c.code,
                "discount_percent": c.discount_percent,
                "max_discount_paise": c.max_discount_paise,
                "used_count": c.used_count,
                "is_active": c.is_active,
            }
            for c in rows
        ],
        request,
    )


@router.post("/admin/coupons", status_code=201)
def create_coupon(
    payload: CouponCreatePayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    clean_code = payload.code.strip().upper()
    if db.scalar(select(ReferralCoupon).where(ReferralCoupon.code == clean_code)):
        raise AppError(409, "COUPON_EXISTS", "A coupon with this code already exists.")
    c = ReferralCoupon(
        code=clean_code,
        discount_percent=payload.discount_percent,
        max_discount_paise=payload.max_discount_paise,
        is_active=True,
    )
    db.add(c)
    db.commit()
    return ok(
        {
            "id": c.id,
            "code": c.code,
            "discount_percent": c.discount_percent,
            "max_discount_paise": c.max_discount_paise,
            "used_count": c.used_count,
            "is_active": c.is_active,
        },
        request,
    )


@router.post("/fees/apply-coupon")
def apply_coupon_to_invoice(
    payload: ApplyCouponPayload,
    request: Request,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "accountant")),
    db: Session = Depends(get_db),
):
    inv = db.get(FeeInvoice, payload.invoice_id)
    if not inv:
        raise AppError(404, "INVOICE_NOT_FOUND", "Invoice not found.")
    if inv.status in ("paid", "waived"):
        raise AppError(400, "INVOICE_CLOSED", "Cannot apply coupon to a paid or waived invoice.")

    clean_code = payload.code.strip().upper()
    coupon = db.scalar(select(ReferralCoupon).where(ReferralCoupon.code == clean_code, ReferralCoupon.is_active.is_(True)))
    if not coupon:
        raise AppError(404, "COUPON_INVALID", "Coupon code is invalid or inactive.")

    discount = min(int(inv.balance_paise * (coupon.discount_percent / 100.0)), coupon.max_discount_paise, inv.balance_paise)
    if discount <= 0:
        raise AppError(400, "NO_DISCOUNT", "No discount applicable to this invoice.")

    inv.total_paise = max(inv.paid_paise, inv.total_paise - discount)
    inv.balance_paise = max(0, inv.balance_paise - discount)
    inv.version += 1
    if inv.balance_paise == 0:
        inv.status = "paid"
    coupon.used_count += 1
    write_audit(db, action="fees.coupon_applied", entity_type="fee_invoice", entity_id=inv.id, actor=ctx.user, actor_role=ctx.role_code, request=request)
    db.commit()
    return ok(
        {
            "invoice_id": inv.id,
            "code": coupon.code,
            "discount_applied_paise": discount,
            "new_balance_paise": inv.balance_paise,
        },
        request,
    )
