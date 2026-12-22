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
from app.models import Batch
from app.seed import bootstrap_neon


@pytest.fixture(scope="module")
def client():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        bootstrap_neon(db)
        # Add an unassigned batch to test teacher scope restriction
        if not db.query(Batch).filter(Batch.code == "9-UNASSIGNED").first():
            db.add(Batch(code="9-UNASSIGNED", name="Class 9 Unassigned", grade_name="Class 9", status="active"))
            db.commit()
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


def test_teacher_attendance_mark_idempotency_conflict_and_parent_alert(client: TestClient):
    th = _login_headers(client, "9820010005", "p5-teacher")
    ph = _login_headers(client, "9820010007", "p5-parent")

    dash = client.get("/api/v1/dashboard/teacher", headers=th).json()["data"]
    batch_id = dash["assigned_batches"][0]["id"]
    target_date = (date.today() - timedelta(days=20)).isoformat()

    roster = client.get(f"/api/v1/attendance/batches/{batch_id}/roster?attendance_date={target_date}", headers=th)
    assert roster.status_code == 200
    r_data = roster.json()["data"]
    assert r_data["current_version"] == 0
    assert len(r_data["students"]) >= 1

    records = [
        {"student_id": s["student_id"], "status": "absent" if i == 0 else "present"}
        for i, s in enumerate(r_data["students"])
    ]
    payload = {
        "attendance_date": target_date,
        "base_version": 0,
        "client_mutation_id": "mut-p5-test-001",
        "records": records,
    }
    res1 = client.post(
        f"/api/v1/attendance/batches/{batch_id}/mark",
        headers={**th, "Idempotency-Key": "mut-p5-test-001"},
        json=payload,
    )
    assert res1.status_code == 200, res1.text
    assert res1.json()["data"]["version"] == 1
    assert res1.json()["data"]["absent_count"] == 1

    # Idempotent retry with same key returns same response without conflict
    res_retry = client.post(
        f"/api/v1/attendance/batches/{batch_id}/mark",
        headers={**th, "Idempotency-Key": "mut-p5-test-001"},
        json=payload,
    )
    assert res_retry.status_code == 200
    assert res_retry.json()["data"]["version"] == 1

    # Stale base_version with NEW mutation ID MUST trigger 409 VERSION_CONFLICT
    stale_payload = {
        "attendance_date": target_date,
        "base_version": 0,
        "client_mutation_id": "mut-p5-stale-002",
        "records": records,
    }
    res_conflict = client.post(f"/api/v1/attendance/batches/{batch_id}/mark", headers=th, json=stale_payload)
    assert res_conflict.status_code == 409
    assert res_conflict.json()["error"]["code"] == "VERSION_CONFLICT"

    # Linked parent received Absent Alert notification
    notifs = client.get("/api/v1/notifications", headers=ph).json()["data"]["items"]
    assert any(n["category"] == "attendance_absent" for n in notifs)


def test_teacher_blocked_from_unassigned_batch(client: TestClient):
    oh = _login_headers(client, "9820010001", "p5-owner")
    th = _login_headers(client, "9820010005", "p5-teacher-2")

    batches = client.get("/api/v1/batches", headers=oh).json()["data"]
    unassigned = next(b for b in batches if b["code"] == "9-UNASSIGNED")

    res = client.get(f"/api/v1/attendance/batches/{unassigned['id']}/roster", headers=th)
    assert res.status_code == 403
    assert res.json()["error"]["code"] == "BATCH_ACCESS_DENIED"


def test_teacher_and_parent_leave_requests(client: TestClient):
    th = _login_headers(client, "9820010005", "p5-teacher-leave")
    created = client.post(
        "/api/v1/leaves",
        headers=th,
        json={
            "from_date": (date.today() + timedelta(days=3)).isoformat(),
            "to_date": (date.today() + timedelta(days=4)).isoformat(),
            "reason": "Medical checkup",
        },
    )
    assert created.status_code == 201
    mine = client.get("/api/v1/leaves/my", headers=th)
    assert mine.status_code == 200
    assert any(l["reason"] == "Medical checkup" for l in mine.json()["data"])
