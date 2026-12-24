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
        os.unlink(_db_file.name)
    except OSError:
        pass


def _login(client: TestClient, phone: str, device_id: str) -> tuple[dict[str, str], str]:
    r1 = client.post("/api/v1/auth/otp/request", json={"phone": phone, "purpose": "login"})
    assert r1.status_code == 200
    otp = r1.json()["data"]["dev_otp_code"]
    r2 = client.post(
        "/api/v1/auth/otp/verify",
        json={"phone": phone, "code": otp, "device_id": device_id, "device_name": f"Test-{device_id}", "client_type": "mobile"},
    )
    assert r2.status_code == 200
    token = r2.json()["data"]["access_token"]
    return {"Authorization": f"Bearer {token}"}, token


def test_teacher_homework_and_material_notify_batch_students_and_parents(client: TestClient):
    teacher_hdr, _ = _login(client, "9820010005", "dev-t-notif")
    student_hdr, _ = _login(client, "9820010006", "dev-s-notif")
    parent_hdr, _ = _login(client, "9820010007", "dev-p-notif")

    # Fetch teacher batches
    tdash = client.get("/api/v1/dashboard/teacher", headers=teacher_hdr).json()["data"]
    batch_id = tdash["assigned_batches"][0]["id"]

    # Teacher assigns homework
    hw_res = client.post(
        "/api/v1/homework",
        headers=teacher_hdr,
        json={"batch_id": batch_id, "subject_name": "Mathematics", "title": "Chapter 5 Quadratic Equations", "due_date": "2027-02-10"},
    )
    assert hw_res.status_code == 201

    # Teacher uploads study material
    mat_res = client.post(
        "/api/v1/materials",
        headers=teacher_hdr,
        json={
            "batch_id": batch_id,
            "subject_name": "Physics",
            "title": "Electrostatics Formula Sheet",
            "description": "Important formulas for JEE",
            "material_type": "pdf",
            "resource_url": "https://example.com/electrostatics.pdf",
        },
    )
    assert mat_res.status_code == 201

    # Student and Parent both received homework + material notifications
    s_notifs = client.get("/api/v1/notifications", headers=student_hdr).json()["data"]
    p_notifs = client.get("/api/v1/notifications", headers=parent_hdr).json()["data"]
    assert any("Chapter 5 Quadratic Equations" in n["body"] for n in s_notifs["items"])
    assert any("Electrostatics Formula Sheet" in n["body"] and n["attachment_url"] == "https://example.com/electrostatics.pdf" for n in s_notifs["items"])
    assert any("Chapter 5 Quadratic Equations" in n["body"] for n in p_notifs["items"])


def test_admin_targeted_send_and_student_rbac(client: TestClient):
    admin_hdr, _ = _login(client, "9820010002", "dev-a-send")
    teacher_hdr, _ = _login(client, "9820010005", "dev-t-send")
    student_hdr, _ = _login(client, "9820010006", "dev-s-send")

    # Student cannot broadcast
    forb = client.post(
        "/api/v1/notifications/send",
        headers=student_hdr,
        json={"title": "Hack", "message": "Nope", "audience_type": "all_users"},
    )
    assert forb.status_code == 403

    # Admin targets all_teachers only
    res = client.post(
        "/api/v1/notifications/send",
        headers=admin_hdr,
        json={
            "title": "Faculty Review Meeting",
            "message": "Meeting at 5 PM in Staff Room.",
            "notification_type": "announcement",
            "audience_type": "all_teachers",
        },
    )
    assert res.status_code == 200
    assert res.json()["data"]["sent_count"] >= 1

    t_items = client.get("/api/v1/notifications", headers=teacher_hdr).json()["data"]["items"]
    s_items = client.get("/api/v1/notifications", headers=student_hdr).json()["data"]["items"]
    assert any(n["title"] == "Faculty Review Meeting" for n in t_items)
    assert not any(n["title"] == "Faculty Review Meeting" for n in s_items)


def test_device_registration_preferences_read_delete_and_websocket(client: TestClient):
    admin_hdr, _ = _login(client, "9820010002", "dev-a-ws")
    student_hdr, student_token = _login(client, "9820010006", "dev-s-ws1")

    # Multi-device registration for same student
    d1 = client.post(
        "/api/v1/notifications/register-device",
        headers=student_hdr,
        json={"device_token": "ExponentPushToken[device-one-123456]", "platform": "android", "device_name": "Pixel 8", "device_id": "d1"},
    )
    d2 = client.post(
        "/api/v1/notifications/register-device",
        headers=student_hdr,
        json={"device_token": "ExponentPushToken[device-two-654321]", "platform": "ios", "device_name": "iPhone 15", "device_id": "d2"},
    )
    assert d1.status_code == 200 and d2.status_code == 200

    # Connect WebSocket and receive real-time event when admin sends urgent notice
    with client.websocket_connect(f"/api/v1/notifications/ws?token={student_token}") as ws:
        hello = ws.receive_json()
        assert hello["type"] == "notification.connected"

        # Disable homework pref, keep urgent bypass working
        pref_put = client.put(
            "/api/v1/notifications/preferences",
            headers=student_hdr,
            json={
                "push_enabled": True,
                "homework_enabled": False,
                "assignment_enabled": True,
                "announcement_enabled": True,
                "exam_enabled": True,
                "fee_enabled": True,
                "timetable_enabled": True,
                "result_enabled": True,
            },
        )
        assert pref_put.status_code == 200

        # Send urgent alert -> arrives over WebSocket immediately
        send_res = client.post(
            "/api/v1/notifications/send",
            headers=admin_hdr,
            json={
                "title": "Rain Holiday Tomorrow",
                "message": "Institute closed due to heavy rain.",
                "notification_type": "emergency",
                "severity": "urgent",
                "audience_type": "all_students",
            },
        )
        assert send_res.status_code == 200
        ws_msg = ws.receive_json()
        assert ws_msg["type"] == "notification.new"
        assert ws_msg["notification"]["title"] == "Rain Holiday Tomorrow"
        notif_id = ws_msg["notification"]["id"]

    # Mark single read & verify unread count drops
    before_cnt = client.get("/api/v1/notifications/unread-count", headers=student_hdr).json()["data"]["unread_count"]
    r_read = client.patch(f"/api/v1/notifications/{notif_id}/read", headers=student_hdr)
    assert r_read.status_code == 200
    after_cnt = client.get("/api/v1/notifications/unread-count", headers=student_hdr).json()["data"]["unread_count"]
    assert after_cnt == before_cnt - 1

    # Delete & read-all
    r_del = client.delete(f"/api/v1/notifications/{notif_id}", headers=student_hdr)
    assert r_del.status_code == 200
    r_all = client.patch("/api/v1/notifications/read-all", headers=student_hdr)
    assert r_all.status_code == 200
    assert client.get("/api/v1/notifications/unread-count", headers=student_hdr).json()["data"]["unread_count"] == 0
