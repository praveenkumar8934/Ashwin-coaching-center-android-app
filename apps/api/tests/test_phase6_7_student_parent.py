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


def test_student_self_timetable_attendance_exams_and_leave(client: TestClient):
    sh = _login_headers(client, "9820010006", "p6-student")
    sd = client.get("/api/v1/dashboard/student", headers=sh).json()["data"]
    sid = sd["student_id"]

    tt = client.get(f"/api/v1/timetable/student/{sid}", headers=sh)
    assert tt.status_code == 200
    assert len(tt.json()["data"]["slots"]) >= 1

    att = client.get(f"/api/v1/attendance/student/{sid}", headers=sh)
    assert att.status_code == 200
    assert len(att.json()["data"]["records"]) >= 1

    ex = client.get(f"/api/v1/students/{sid}/exams-and-results", headers=sh)
    assert ex.status_code == 200
    assert len(ex.json()["data"]["upcoming_exams"]) >= 1
    assert len(ex.json()["data"]["published_results"]) >= 1

    lv = client.post(
        "/api/v1/leaves",
        headers=sh,
        json={
            "from_date": (date.today() + timedelta(days=5)).isoformat(),
            "to_date": (date.today() + timedelta(days=5)).isoformat(),
            "reason": "School annual day",
        },
    )
    assert lv.status_code == 201


def test_parent_linked_children_scope_and_idor_protection(client: TestClient):
    oh = _login_headers(client, "9820010001", "p7-owner")
    all_students = client.get("/api/v1/students", headers=oh).json()["data"]
    unlinked = next(s for s in all_students if s["full_name"] == "Rohan Patil")

    ph = _login_headers(client, "9820010007", "p7-parent")
    pd = client.get("/api/v1/dashboard/parent", headers=ph).json()["data"]
    child1_id = pd["children"][0]["id"]
    child2_id = pd["children"][1]["id"]

    # Both linked children accessible
    assert client.get(f"/api/v1/timetable/student/{child1_id}", headers=ph).status_code == 200
    assert client.get(f"/api/v1/timetable/student/{child2_id}", headers=ph).status_code == 200

    # Existing unlinked student strictly denied (403 CHILD_ACCESS_DENIED)
    blocked = client.get(f"/api/v1/timetable/student/{unlinked['id']}", headers=ph)
    assert blocked.status_code == 403
    assert blocked.json()["error"]["code"] == "CHILD_ACCESS_DENIED"
