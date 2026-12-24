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
from app.models import User
from app.seed import bootstrap_neon


@pytest.fixture(scope="module")
def client():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        bootstrap_neon(db)
        # Ensure admin has a known email for Google Sign-In test
        admin = db.query(User).filter(User.phone == "+919820010002").first()
        if admin and not admin.email:
            admin.email = "admin@ashwincoaching.in"
            db.commit()
    finally:
        db.close()
    with TestClient(app) as c:
        yield c
    try:
        os.unlink(_db_file.name)
    except OSError:
        pass


def test_google_login_verified_email_and_unregistered_rejection(client: TestClient, monkeypatch):
    from app.routers import auth as auth_router

    monkeypatch.setattr(
        auth_router,
        "_verify_google_id_token",
        lambda _token: {"email": "admin@ashwincoaching.in", "email_verified": "true"},
    )
    res = client.post(
        "/api/v1/auth/google",
        json={"id_token": "fake-valid-google-id-token-123456", "device_id": "dev-g1", "device_name": "Pixel"},
    )
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["user"]["role_code"] == "admin"
    assert data["access_token"]
    assert data["refresh_token"]

    # Unregistered email should be rejected with 404
    monkeypatch.setattr(
        auth_router,
        "_verify_google_id_token",
        lambda _token: {"email": "unknown.person@gmail.com", "email_verified": "true"},
    )
    res_unknown = client.post(
        "/api/v1/auth/google",
        json={"id_token": "fake-valid-google-id-token-999999", "device_id": "dev-g2", "device_name": "Pixel"},
    )
    assert res_unknown.status_code == 404
