from __future__ import annotations

import os
import tempfile
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

_db_file = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_db_file.close()
os.environ["DATABASE_URL"] = f"sqlite:///{_db_file.name}"
os.environ["APP_ENV"] = "development"
os.environ["SEED_DEV_DATA"] = "true"
os.environ["OTP_RESEND_SECONDS"] = "0"

from app.core.database import Base, SessionLocal, engine
from app.main import app
from app.seed import bootstrap_neon


@pytest.fixture(scope="module")
def client():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        bootstrap_neon(db)
    finally:
        db.close()
    with TestClient(app) as c:
        yield c
    try:
        engine.dispose()
        os.unlink(_db_file.name)
    except OSError:
        pass


def _login_headers(client: TestClient, phone: str, dev_id: str) -> dict[str, str]:
    req = client.post("/api/v1/auth/otp/request", json={"phone": phone})
    assert req.status_code == 200, req.text
    code = req.json()["data"]["dev_otp_code"]
    ver = client.post("/api/v1/auth/otp/verify", json={"phone": phone, "code": code, "device_id": dev_id})
    assert ver.status_code == 200, ver.text
    return {"Authorization": f"Bearer {ver.json()['data']['access_token']}"}


def test_ptm_booking_idor_blocked(client: TestClient):
    owner_h = _login_headers(client, "9820010001", "sec-owner")
    parent_h = _login_headers(client, "9820010007", "sec-parent")

    students = client.get("/api/v1/students", headers=owner_h).json()["data"]
    unlinked = next(s for s in students if s["full_name"] == "Rohan Patil")

    slot_resp = client.post(
        "/api/v1/admin/ptm/slots",
        headers=owner_h,
        json={
            "title": "PTM Slot Security Test",
            "ptm_date": (date.today() + timedelta(days=3)).isoformat(),
            "time_slot": "10:00 AM",
            "teacher_name": "Prof. Sharma",
        },
    )
    assert slot_resp.status_code == 201, slot_resp.text
    slot_id = slot_resp.json()["data"]["id"]

    # Parent cannot book PTM for an unlinked student
    book_resp = client.post(
        f"/api/v1/admin/ptm/slots/{slot_id}/book",
        headers=parent_h,
        json={"student_id": unlinked["id"]},
    )
    assert book_resp.status_code == 403, book_resp.text


def test_teacher_payroll_installments_and_coupon_runtime_fixes(client: TestClient):
    owner_h = _login_headers(client, "9820010001", "sec-owner-2")

    payroll = client.get("/api/v1/admin/admin/teacher-payroll", headers=owner_h)
    assert payroll.status_code == 200, payroll.text
    assert isinstance(payroll.json()["data"], list)

    students = client.get("/api/v1/students", headers=owner_h).json()["data"]
    rohan = next(s for s in students if s["full_name"] == "Rohan Patil")

    inst_resp = client.post(
        "/api/v1/admin/fees/create-installments",
        headers=owner_h,
        json={
            "student_id": rohan["id"],
            "total_amount_paise": 200000,
            "num_installments": 2,
            "first_due_date": (date.today() + timedelta(days=7)).isoformat(),
            "title_prefix": "Term Fee",
        },
    )
    assert inst_resp.status_code == 201, inst_resp.text
    inv_id = inst_resp.json()["data"]["invoice_ids"][0]

    coupon_resp = client.post(
        "/admin/coupons",
        headers=owner_h,
        json={"code": "SECSAVE10", "discount_percent": 10, "max_discount_paise": 50000},
    )
    assert coupon_resp.status_code == 201, coupon_resp.text

    apply_resp = client.post(
        "/fees/apply-coupon",
        headers=owner_h,
        json={"invoice_id": inv_id, "code": "SECSAVE10"},
    )
    assert apply_resp.status_code == 200, apply_resp.text
    assert apply_resp.json()["data"]["discount_applied_paise"] == 10000
    assert apply_resp.json()["data"]["new_balance_paise"] == 90000


def test_report_card_and_weekly_report_runtime_fixes(client: TestClient):
    parent_h = _login_headers(client, "9820010007", "sec-parent-2")
    owner_h = _login_headers(client, "9820010001", "sec-owner-3")

    students = client.get("/api/v1/students", headers=owner_h).json()["data"]
    aarav = next(s for s in students if s["full_name"] == "Aarav Sharma")

    rc = client.get(f"/api/v1/student/report-card/{aarav['id']}", headers=parent_h)
    assert rc.status_code == 200, rc.text

    wr = client.get(f"/api/v1/dashboard/parent/weekly-report/{aarav['id']}", headers=parent_h)
    assert wr.status_code == 200, wr.text


def test_qr_checkin_and_doubt_url_validation(client: TestClient):
    owner_h = _login_headers(client, "9820010001", "sec-owner-4")
    students = client.get("/api/v1/students", headers=owner_h).json()["data"]
    rohan = next(s for s in students if s["full_name"] == "Rohan Patil")

    id_card = client.get(f"/api/v1/students/{rohan['id']}/id-card", headers=owner_h)
    assert id_card.status_code == 200, id_card.text
    qr_payload = id_card.json()["data"]["qr_payload"]

    checkin = client.post("/api/v1/attendance/qr-checkin", headers=owner_h, json={"qr_payload": qr_payload})
    assert checkin.status_code == 200, checkin.text
    assert checkin.json()["data"]["status"] == "present"

    # Student doubt rejects javascript: URL
    stu_h = _login_headers(client, "9820010006", "sec-stu-1")
    bad_doubt = client.post(
        "/api/v1/doubts",
        headers=stu_h,
        json={
            "subject_name": "Physics",
            "question": "What is Newton's second law?",
            "attachment_url": "javascript:alert(1)",
        },
    )
    assert bad_doubt.status_code == 422, bad_doubt.text


def test_delete_my_account_deactivates_and_revokes_session(client: TestClient):
    # Register a fresh student account via email and then delete it
    reg = client.post(
        "/api/v1/auth/email/register",
        json={
            "full_name": "Temp Delete Student",
            "email": "temp.delete.sec@example.com",
            "password": "Password123!",
            "account_role": "student",
            "device_id": "sec-del-dev",
        },
    )
    assert reg.status_code == 201, reg.text
    token = reg.json()["data"]["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    del_resp = client.delete("/api/v1/profile/me", headers=headers)
    assert del_resp.status_code == 200, del_resp.text

    me_resp = client.get("/api/v1/auth/me", headers=headers)
    assert me_resp.status_code == 401
