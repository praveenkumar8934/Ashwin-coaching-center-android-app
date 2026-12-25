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
from app.core.security import hash_password
from app.main import app
from app.models import User
from app.seed import bootstrap_neon


@pytest.fixture(scope="module")
def client():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        bootstrap_neon(db)
        admin = db.query(User).filter(User.phone == "+919820010002").first()
        if admin:
            admin.email = "admin@ashwincoaching.in"
            admin.password_hash = hash_password("Ashwin@2026")
            db.commit()
    finally:
        db.close()
    with TestClient(app) as c:
        yield c
    try:
        os.unlink(_db_file.name)
    except OSError:
        pass


def test_student_email_register_create_profile_and_admin_approval_unlock(client: TestClient):
    # 1. Student registers via Email
    reg = client.post(
        "/api/v1/auth/email/register",
        json={
            "full_name": "Riya Verma",
            "email": "riya.verma@example.com",
            "password": "Password123",
            "device_id": "dev-riya-1",
            "device_name": "Pixel",
        },
    )
    assert reg.status_code == 201
    reg_data = reg.json()["data"]
    assert reg_data["user"]["role_code"] == "student"
    assert reg_data["user"]["admission_status"] == "needs_profile"

    # 2. Student logs in via Email
    login = client.post(
        "/api/v1/auth/email/login",
        json={
            "email": "riya.verma@example.com",
            "password": "Password123",
            "device_id": "dev-riya-1",
            "device_name": "Pixel",
        },
    )
    assert login.status_code == 200
    s_hdr = {"Authorization": f"Bearer {login.json()['data']['access_token']}"}

    # 3. Student submits Create Your Profile
    batches = client.get("/api/v1/auth/public-batches").json()["data"]
    assert len(batches) >= 1
    prof = client.post(
        "/api/v1/auth/student/self-profile",
        headers=s_hdr,
        json={
            "full_name": "Riya Verma",
            "target_grade": "Class 10",
            "phone": "9899112233",
            "preferred_batch_id": batches[0]["id"],
            "parent_name": "Suresh Verma",
            "parent_phone": "9899112244",
        },
    )
    assert prof.status_code == 201
    assert prof.json()["data"]["admission_status"] == "pending_approval"
    enq_id = prof.json()["data"]["enquiry_id"]

    # 4. Admin logs in via Email and approves request
    admin_login = client.post(
        "/api/v1/auth/email/login",
        json={
            "email": "admin@ashwincoaching.in",
            "password": "Ashwin@2026",
            "device_id": "dev-admin-email",
            "device_name": "Pixel",
        },
    )
    assert admin_login.status_code == 200
    a_hdr = {"Authorization": f"Bearer {admin_login.json()['data']['access_token']}"}

    # Admin sees pending_approval notification & enquiry
    a_notifs = client.get("/api/v1/notifications", headers=a_hdr).json()["data"]["items"]
    assert any("Riya Verma" in n["body"] for n in a_notifs)

    conv = client.post(f"/api/v1/enquiries/{enq_id}/convert", headers=a_hdr, json={})
    assert conv.status_code == 200

    # 5. Student app is now unlocked (admission_status == approved) and dashboard loads
    me = client.get("/api/v1/auth/me", headers=s_hdr).json()["data"]["user"]
    assert me["admission_status"] == "approved"
    sdash = client.get("/api/v1/dashboard/student", headers=s_hdr)
    assert sdash.status_code == 200


def test_teacher_email_register_create_profile_and_admin_approval_unlock(client: TestClient):
    # 1. Teacher registers via Email
    reg = client.post(
        "/api/v1/auth/email/register",
        json={
            "full_name": "Prof. Amit Sharma",
            "email": "amit.teacher@example.com",
            "password": "Password123",
            "account_role": "teacher",
            "device_id": "dev-amit-1",
            "device_name": "Pixel",
        },
    )
    assert reg.status_code == 201
    reg_data = reg.json()["data"]
    assert reg_data["user"]["role_code"] == "teacher"
    assert reg_data["user"]["admission_status"] == "needs_profile"
    t_hdr = {"Authorization": f"Bearer {reg_data['access_token']}"}

    # 2. Teacher submits Create Teacher Profile
    prof = client.post(
        "/api/v1/auth/teacher/self-profile",
        headers=t_hdr,
        json={
            "full_name": "Prof. Amit Sharma",
            "phone": "9899556677",
            "designation": "Senior Physics Faculty",
            "subjects": "Physics, Mathematics",
            "qualification": "M.Sc. Physics",
            "experience_years": "6 years",
        },
    )
    assert prof.status_code == 201
    assert prof.json()["data"]["admission_status"] == "pending_approval"
    req_id = prof.json()["data"]["request_id"]

    # 3. Admin logs in via Email and approves Teacher Request
    admin_login = client.post(
        "/api/v1/auth/email/login",
        json={
            "email": "admin@ashwincoaching.in",
            "password": "Ashwin@2026",
            "device_id": "dev-admin-tr",
            "device_name": "Pixel",
        },
    )
    assert admin_login.status_code == 200
    a_hdr = {"Authorization": f"Bearer {admin_login.json()['data']['access_token']}"}

    reqs = client.get("/api/v1/teacher-requests", headers=a_hdr).json()["data"]
    assert any(r["id"] == req_id and r["status"] == "pending_approval" for r in reqs)

    appr = client.post(f"/api/v1/teacher-requests/{req_id}/approve", headers=a_hdr)
    assert appr.status_code == 200
    assert appr.json()["data"]["employee_code"].startswith("EMP-")

    # 4. Teacher Portal is now unlocked
    me = client.get("/api/v1/auth/me", headers=t_hdr).json()["data"]["user"]
    assert me["admission_status"] == "approved"
    tdash = client.get("/api/v1/dashboard/teacher", headers=t_hdr)
    assert tdash.status_code == 200
