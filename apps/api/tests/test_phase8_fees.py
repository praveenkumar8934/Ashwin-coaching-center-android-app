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


def test_offline_partial_payment_idempotency_and_receipt(client: TestClient):
    oh = _login_headers(client, "9820010001", "p8-owner")
    students = client.get("/api/v1/students", headers=oh).json()["data"]
    rohan = next(s for s in students if s["full_name"] == "Rohan Patil")

    fees_before = client.get(f"/api/v1/fees/student/{rohan['id']}", headers=oh).json()["data"]
    inv = fees_before["invoices"][0]
    assert inv["balance_paise"] == 250000

    # Partial payment of ₹1,000 (100000 paise)
    pay_payload = {
        "student_id": rohan["id"],
        "invoice_id": inv["id"],
        "amount_paise": 100000,
        "payment_mode": "cash",
        "client_mutation_id": "idem-cash-001",
    }
    p1 = client.post("/api/v1/fees/payments/offline", headers={**oh, "Idempotency-Key": "idem-cash-001"}, json=pay_payload)
    assert p1.status_code == 201, p1.text
    assert p1.json()["data"]["invoice_balance_paise"] == 150000
    assert p1.json()["data"]["invoice_status"] == "partially_paid"
    rcp_id = p1.json()["data"]["receipt_id"]

    # Replay same Idempotency-Key -> MUST NOT double charge!
    p1_replay = client.post("/api/v1/fees/payments/offline", headers={**oh, "Idempotency-Key": "idem-cash-001"}, json=pay_payload)
    assert p1_replay.status_code == 201
    assert p1_replay.json()["data"]["receipt_id"] == rcp_id

    # Fetch digital receipt snapshot
    rcp = client.get(f"/api/v1/fees/receipts/{rcp_id}", headers=oh)
    assert rcp.status_code == 200
    assert rcp.json()["data"]["snapshot"]["student_name"] == "Rohan Patil"


def test_online_razorpay_order_signature_verification_and_security(client: TestClient):
    ph = _login_headers(client, "9820010007", "p8-parent")
    pd = client.get("/api/v1/dashboard/parent", headers=ph).json()["data"]
    aarav_id = pd["children"][0]["id"]

    fees = client.get(f"/api/v1/fees/student/{aarav_id}", headers=ph).json()["data"]
    inv = fees["invoices"][0]
    assert inv["balance_paise"] == 450000

    order = client.post(
        "/api/v1/fees/payments/online-orders",
        headers=ph,
        json={
            "student_id": aarav_id,
            "invoice_id": inv["id"],
            "amount_paise": 450000,
            "client_mutation_id": "idem-rzp-001",
        },
    )
    assert order.status_code == 200, order.text
    odata = order.json()["data"]

    # Forged signature MUST be rejected
    forged = client.post(
        "/api/v1/fees/payments/online-orders/verify",
        headers=ph,
        json={
            "provider_order_id": odata["provider_order_id"],
            "provider_payment_id": odata["dev_sandbox_payment_id"],
            "provider_signature": "forged_signature_123456",
        },
    )
    assert forged.status_code == 400
    assert forged.json()["error"]["code"] == "INVALID_PAYMENT_SIGNATURE"

    # Valid signature succeeds and settles invoice
    verified = client.post(
        "/api/v1/fees/payments/online-orders/verify",
        headers=ph,
        json={
            "provider_order_id": odata["provider_order_id"],
            "provider_payment_id": odata["dev_sandbox_payment_id"],
            "provider_signature": odata["dev_sandbox_signature"],
        },
    )
    assert verified.status_code == 200
    assert verified.json()["data"]["verified"] is True
    assert verified.json()["data"]["receipt_number"].startswith("RCP-")

    fees_after = client.get(f"/api/v1/fees/student/{aarav_id}", headers=ph).json()["data"]
    assert fees_after["pending_total_paise"] == 0


def test_student_cannot_collect_cash_or_view_collection_report(client: TestClient):
    sh = _login_headers(client, "9820010006", "p8-student")
    assert client.get("/api/v1/fees/reports/collection", headers=sh).status_code == 403
    assert client.post(
        "/api/v1/fees/payments/offline",
        headers=sh,
        json={"student_id": "x", "invoice_id": "y", "amount_paise": 100, "payment_mode": "cash", "client_mutation_id": "abc12345"},
    ).status_code == 403
