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


def _otp_login(client: TestClient, phone: str, device_id: str = "dev-test-device-001"):
    req = client.post("/api/v1/auth/otp/request", json={"phone": phone})
    assert req.status_code == 200, req.text
    code = req.json()["data"]["dev_otp_code"]
    ver = client.post(
        "/api/v1/auth/otp/verify",
        json={"phone": phone, "code": code, "device_id": device_id, "device_name": "Pixel 8 Test"},
    )
    assert ver.status_code == 200, ver.text
    return ver.json()["data"]


def test_app_config(client: TestClient):
    res = client.get("/api/v1/app/config")
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["otp_login_enabled"] is True
    assert data["payment_provider"] == "razorpay"


def test_otp_login_refresh_rotation_and_reuse_detection(client: TestClient):
    tokens = _otp_login(client, "9820010001")
    assert tokens["user"]["role_code"] == "owner"
    old_refresh = tokens["refresh_token"]

    admin_dash = client.get(
        "/api/v1/dashboard/admin",
        headers={"Authorization": f"Bearer {tokens['access_token']}"},
    )
    assert admin_dash.status_code == 200
    assert admin_dash.json()["data"]["total_students"] >= 3

    ref = client.post("/api/v1/auth/refresh", json={"refresh_token": old_refresh, "device_id": "dev-test-device-001"})
    assert ref.status_code == 200
    assert ref.json()["data"]["refresh_token"] != old_refresh

    # Reusing rotated refresh token revokes session family
    reuse = client.post("/api/v1/auth/refresh", json={"refresh_token": old_refresh, "device_id": "dev-test-device-001"})
    assert reuse.status_code == 401
    assert reuse.json()["error"]["code"] == "SESSION_COMPROMISED"


def test_teacher_dashboard_and_rbac(client: TestClient):
    tokens = _otp_login(client, "+919820010005", "dev-teacher-001")
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}

    td = client.get("/api/v1/dashboard/teacher", headers=headers)
    assert td.status_code == 200
    assert len(td.json()["data"]["assigned_batches"]) >= 1

    # Teacher must NOT access admin dashboard
    ad = client.get("/api/v1/dashboard/admin", headers=headers)
    assert ad.status_code == 403


def test_parent_multi_child_and_idor_block(client: TestClient):
    tokens = _otp_login(client, "9820010007", "dev-parent-001")
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}

    pd = client.get("/api/v1/dashboard/parent", headers=headers)
    assert pd.status_code == 200
    children = pd.json()["data"]["children"]
    assert len(children) == 2

    # Accessing second linked child works
    c2 = client.get(f"/api/v1/dashboard/parent?student_id={children[1]['id']}", headers=headers)
    assert c2.status_code == 200
    assert c2.json()["data"]["selected_child"]["student_id"] == children[1]["id"]

    # Accessing unlinked student ID MUST fail with 403
    idor = client.get("/api/v1/dashboard/parent?student_id=00000000-0000-7000-8000-000000000999", headers=headers)
    assert idor.status_code == 403
    assert idor.json()["error"]["code"] == "CHILD_ACCESS_DENIED"


def test_student_dashboard_and_push_token(client: TestClient):
    tokens = _otp_login(client, "9820010006", "dev-student-001")
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}

    sd = client.get("/api/v1/dashboard/student", headers=headers)
    assert sd.status_code == 200
    assert sd.json()["data"]["admission_number"] == "ACC-2026-0001"

    reg = client.post(
        "/api/v1/users/me/push-tokens",
        headers=headers,
        json={"expo_push_token": "ExponentPushToken[test1234567890]", "device_id": "dev-student-001", "platform": "android"},
    )
    assert reg.status_code == 200
    assert reg.json()["data"]["registered"] is True
