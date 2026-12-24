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
    code = req.json()["data"]["dev_otp_code"]
    ver = client.post("/api/v1/auth/otp/verify", json={"phone": phone, "code": code, "device_id": dev_id})
    return {"Authorization": f"Bearer {ver.json()['data']['access_token']}"}


def test_admin_expenses_audit_and_exam_publish_flow(client: TestClient):
    ah = _login_headers(client, "9820010002", "sa-admin")
    th = _login_headers(client, "9820010005", "sa-teacher")

    exp = client.post(
        "/api/v1/expenses",
        headers=ah,
        json={"category": "Electricity", "description": "AC & Hall Lights Bill", "amount_paise": 350000, "payment_mode": "upi"},
    )
    assert exp.status_code == 201
    exps = client.get("/api/v1/expenses", headers=ah).json()["data"]
    assert exps["total_paise"] >= 350000

    batches = client.get("/api/v1/batches", headers=ah).json()["data"]
    b_id = batches[0]["id"]

    # Teacher creates exam, enters marks, Admin publishes
    exam = client.post(
        "/api/v1/exams",
        headers=th,
        json={"batch_id": b_id, "title": "Monthly Test", "subject_name": "Physics", "exam_date": date.today().isoformat(), "max_marks": 50},
    )
    assert exam.status_code == 201
    ex_id = exam.json()["data"]["id"]

    roster = client.get(f"/api/v1/exams/{ex_id}/marks", headers=th).json()["data"]["entries"]
    assert len(roster) >= 1
    save = client.put(
        f"/api/v1/exams/{ex_id}/marks",
        headers=th,
        json={"entries": [{"student_id": roster[0]["student_id"], "marks_obtained": 44, "is_absent": False}]},
    )
    assert save.status_code == 200

    pub = client.post(f"/api/v1/exams/{ex_id}/publish", headers=ah)
    assert pub.status_code == 200
    assert pub.json()["data"]["status"] == "published"

    logs = client.get("/api/v1/audit-logs", headers=ah)
    assert logs.status_code == 200
    assert len(logs.json()["data"]) >= 1


def test_teacher_homework_materials_doubts_and_syllabus(client: TestClient):
    ah = _login_headers(client, "9820010002", "sa-admin-2")
    th = _login_headers(client, "9820010005", "sa-teacher-2")
    sh = _login_headers(client, "9820010006", "sa-student-2")

    batches = client.get("/api/v1/batches", headers=ah).json()["data"]
    b_id = batches[0]["id"]

    hw = client.post(
        "/api/v1/homework",
        headers=th,
        json={"batch_id": b_id, "subject_name": "Physics", "title": "Solve 5 Mirror Ray Diagrams", "due_date": (date.today() + timedelta(days=2)).isoformat()},
    )
    assert hw.status_code == 201

    mat = client.post(
        "/api/v1/materials",
        headers=th,
        json={"batch_id": b_id, "subject_name": "Physics", "title": "Ray Diagrams PDF", "material_type": "pdf", "resource_url": "https://ashwincoaching.in/ray.pdf"},
    )
    assert mat.status_code == 201

    # Student asks doubt, teacher answers it
    d = client.post("/api/v1/doubts", headers=sh, json={"subject_name": "Physics", "question": "What is virtual image?"}).json()["data"]
    ans = client.patch(f"/api/v1/doubts/{d['id']}/answer", headers=th, json={"answer": "An image that cannot be captured on a screen."})
    assert ans.status_code == 200
    assert ans.json()["data"]["status"] == "answered"

    # Syllabus create & toggle
    top = client.post("/api/v1/syllabus", headers=th, json={"batch_id": b_id, "subject_name": "Physics", "title": "Snell's Law"}).json()["data"]
    tog = client.patch(f"/api/v1/syllabus/{top['id']}/toggle", headers=th)
    assert tog.status_code == 200
    assert tog.json()["data"]["is_completed"] is True
