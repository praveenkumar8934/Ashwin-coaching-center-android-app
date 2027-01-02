from __future__ import annotations

import os
import tempfile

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
    ver = client.post(
        "/api/v1/auth/otp/verify",
        json={"phone": phone, "code": code, "device_id": dev_id, "device_name": "pytest", "client_type": "mobile"},
    )
    assert ver.status_code == 200, ver.text
    return {"Authorization": f"Bearer {ver.json()['data']['access_token']}"}


def test_staff_create_timed_quiz_and_student_auto_result(client: TestClient):
    th = _login_headers(client, "9820010005", "nf-teacher")
    sh = _login_headers(client, "9820010006", "nf-student")

    dash = client.get("/api/v1/batches", headers=th)
    assert dash.status_code == 200
    batch_id = dash.json()["data"][0]["id"]

    created = client.post(
        "/api/v1/staff/quizzes",
        headers=th,
        json={
            "batch_id": batch_id,
            "subject_name": "Physics",
            "title": "Laws of Motion Timed Test",
            "duration_minutes": 10,
            "questions": [
                {
                    "question_text": "SI unit of force?",
                    "options": ["Newton", "Joule", "Watt", "Pascal"],
                    "correct_index": 0,
                    "explanation": "Force is measured in Newtons.",
                },
                {
                    "question_text": "F = m * ?",
                    "options": ["v", "a", "t", "p"],
                    "correct_index": 1,
                    "explanation": "Newton's second law.",
                },
            ],
        },
    )
    assert created.status_code == 201, created.text
    quiz_id = created.json()["data"]["id"]

    listed = client.get("/api/v1/staff/quizzes/manage", headers=th)
    assert listed.status_code == 200
    assert any(q["id"] == quiz_id for q in listed.json()["data"])

    detail = client.get(f"/api/v1/quizzes/{quiz_id}", headers=sh)
    assert detail.status_code == 200
    qs = detail.json()["data"]["questions"]
    assert len(qs) == 2

    sub = client.post(
        f"/api/v1/quizzes/{quiz_id}/attempt",
        headers=sh,
        json={"answers": {qs[0]["id"]: 0, qs[1]["id"]: 0}},
    )
    assert sub.status_code in (200, 201), sub.text
    assert sub.json()["data"]["score"] == 1
    assert sub.json()["data"]["total_questions"] == 2


def test_shareable_pdf_fee_receipt_generation_and_token_security(client: TestClient):
    ah = _login_headers(client, "9820010002", "nf-admin")
    sh = _login_headers(client, "9820010006", "nf-student-2")

    st_dash = client.get("/api/v1/dashboard/student", headers=sh)
    assert st_dash.status_code == 200, st_dash.text
    student_id = st_dash.json()["data"]["student_id"]

    inv = client.post(
        "/api/v1/fees/invoices",
        headers=ah,
        json={"student_id": student_id, "period_label": "Jan 2027", "due_date": "2027-01-15", "total_paise": 250000},
    )
    assert inv.status_code == 201, inv.text
    invoice_id = inv.json()["data"]["id"]

    pay = client.post(
        "/api/v1/fees/payments/offline",
        headers={**ah, "Idempotency-Key": "nf-pdf-pay-1"},
        json={
            "student_id": student_id,
            "invoice_id": invoice_id,
            "amount_paise": 250000,
            "payment_mode": "cash",
            "client_mutation_id": "nf-pdf-pay-1",
        },
    )
    assert pay.status_code == 201, pay.text
    receipt_id = pay.json()["data"]["receipt_id"]

    link_res = client.get(f"/api/v1/fees/receipts/{receipt_id}/pdf-link", headers=sh)
    assert link_res.status_code == 200, link_res.text
    pdf_url = link_res.json()["data"]["pdf_url"]
    token = pdf_url.split("token=")[1]

    pdf_res = client.get(f"/api/v1/fees/receipts/{receipt_id}/pdf", params={"token": token})
    assert pdf_res.status_code == 200
    assert pdf_res.headers["content-type"].startswith("application/pdf")
    assert pdf_res.content.startswith(b"%PDF-1.4")

    bad_res = client.get(f"/api/v1/fees/receipts/{receipt_id}/pdf", params={"token": "invalid.token.here"})
    assert bad_res.status_code == 401


def test_fee_due_reminders_absent_alerts_and_exam_toppers(client: TestClient):
    ah = _login_headers(client, "9820010002", "nf-admin-2")
    th = _login_headers(client, "9820010005", "nf-teacher-2")
    sh = _login_headers(client, "9820010006", "nf-student-3")

    st_dash = client.get("/api/v1/dashboard/student", headers=sh).json()["data"]
    student_id = st_dash["student_id"]
    batch_id = client.get("/api/v1/batches", headers=th).json()["data"][0]["id"]

    # Verify reminder dispatch + due_contacts on existing unpaid invoices
    from datetime import date, timedelta
    tomorrow = (date.today() + timedelta(days=1)).isoformat()
    rem = client.post("/api/v1/admin/fees/send-reminders", headers=ah, params={"due_within_days": 365, "only_due_soon": False})
    assert rem.status_code == 200, rem.text
    assert rem.json()["data"]["reminders_sent"] >= 1
    assert len(rem.json()["data"]["due_contacts"]) >= 1

    # Verify absent alert endpoint returns cleanly
    abs_res = client.post("/api/v1/admin/attendance/notify-absent", headers=ah)
    assert abs_res.status_code == 200, abs_res.text
    assert "notified_count" in abs_res.json()["data"]
    assert "absent_contacts" in abs_res.json()["data"]

    # Create exam, enter marks, publish, and verify /exams/toppers
    ex = client.post(
        "/api/v1/exams",
        headers=th,
        json={"batch_id": batch_id, "subject_name": "Maths", "title": "Unit Test 1", "exam_date": tomorrow, "max_marks": 100},
    )
    assert ex.status_code == 201, ex.text
    exam_id = ex.json()["data"]["id"]

    save_m = client.put(
        f"/api/v1/exams/{exam_id}/marks",
        headers=th,
        json={"entries": [{"student_id": student_id, "marks_obtained": 94, "is_absent": False}]},
    )
    assert save_m.status_code == 200, save_m.text

    pub = client.post(f"/api/v1/exams/{exam_id}/publish", headers=ah)
    assert pub.status_code == 200, pub.text

    top = client.get("/api/v1/exams/toppers", headers=sh)
    assert top.status_code == 200, top.text
    top_data = top.json()["data"]
    assert top_data is not None
    assert top_data["exam_id"] == exam_id
    assert top_data["toppers"][0]["rank"] == 1
    assert top_data["toppers"][0]["marks_obtained"] == 94.0
