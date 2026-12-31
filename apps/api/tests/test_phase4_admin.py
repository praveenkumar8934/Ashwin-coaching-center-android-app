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
    code = req.json()["data"]["dev_otp_code"]
    ver = client.post("/api/v1/auth/otp/verify", json={"phone": phone, "code": code, "device_id": dev_id})
    return {"Authorization": f"Bearer {ver.json()['data']['access_token']}"}


def test_student_crud_and_id_card(client: TestClient):
    h = _login_headers(client, "9820010001", "p4-owner")

    batches = client.get("/api/v1/batches", headers=h).json()["data"]
    assert len(batches) >= 2

    created = client.post(
        "/api/v1/students",
        headers=h,
        json={
            "full_name": "Karan Mehta",
            "grade_name": "Class 10",
            "batch_id": batches[0]["id"],
            "guardian_name": "Suresh Mehta",
            "guardian_phone": "9820055555",
        },
    )
    assert created.status_code == 201, created.text
    sid = created.json()["data"]["id"]

    search = client.get("/api/v1/students?search=Karan", headers=h)
    assert search.status_code == 200
    assert any(s["id"] == sid for s in search.json()["data"])

    detail = client.get(f"/api/v1/students/{sid}", headers=h)
    assert detail.status_code == 200
    assert len(detail.json()["data"]["guardians"]) == 1

    card = client.get(f"/api/v1/students/{sid}/id-card", headers=h)
    assert card.status_code == 200
    assert "ACC-SIG:" in card.json()["data"]["qr_payload"]

    upd = client.patch(f"/api/v1/students/{sid}/status", headers=h, json={"status": "inactive"})
    assert upd.status_code == 200
    assert upd.json()["data"]["status"] == "inactive"


def test_teachers_enquiries_convert_announcements_and_leaves(client: TestClient):
    h = _login_headers(client, "9820010002", "p4-admin")

    t_res = client.post(
        "/api/v1/teachers",
        headers=h,
        json={"full_name": "Prof. Neha Gupta", "phone": "9820066666", "designation": "Chemistry Faculty"},
    )
    assert t_res.status_code == 201, t_res.text

    eq = client.post(
        "/api/v1/enquiries",
        headers=h,
        json={"student_name": "Riya Singh", "phone": "9820077777", "target_grade": "Class 9"},
    )
    assert eq.status_code == 201
    eid = eq.json()["data"]["id"]

    conv = client.post(f"/api/v1/enquiries/{eid}/convert", headers=h, json={})
    assert conv.status_code == 200
    assert conv.json()["data"]["admission_number"].startswith("ACC-")

    ann = client.post(
        "/api/v1/announcements",
        headers=h,
        json={"title": "PTM This Saturday", "body": "Parent teacher meeting starts at 10 AM.", "priority": "important"},
    )
    assert ann.status_code == 201
    assert ann.json()["data"]["notified_users"] >= 5

    leaves = client.get("/api/v1/leaves", headers=h).json()["data"]
    assert len(leaves) >= 1
    rev = client.patch(f"/api/v1/leaves/{leaves[0]['id']}/review", headers=h, json={"status": "approved"})
    assert rev.status_code == 200
    assert rev.json()["data"]["status"] == "approved"


def test_student_cannot_access_admin_crud(client: TestClient):
    sh = _login_headers(client, "9820010006", "p4-student")
    assert client.get("/api/v1/students", headers=sh).status_code == 403
    assert client.get("/api/v1/teachers", headers=sh).status_code == 403
    assert client.get("/api/v1/enquiries", headers=sh).status_code == 403
