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
from app.models import Batch, PracticeQuiz, QuizQuestion, StudyMaterial
from app.seed import bootstrap_neon


@pytest.fixture(scope="module")
def client():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        bootstrap_neon(db)
        b10 = db.query(Batch).filter(Batch.code == "10-CBSE-A").first()
        if b10:
            db.add(
                StudyMaterial(
                    batch_id=b10.id,
                    subject_name="Physics",
                    title="Optics Formula Sheet",
                    description="Key mirror and lens formulas",
                    material_type="pdf",
                    resource_url="https://ashwincoaching.in/notes/optics.pdf",
                )
            )
            q = PracticeQuiz(batch_id=b10.id, subject_name="Physics", title="Light & Optics Quick Quiz", duration_minutes=10)
            db.add(q)
            db.flush()
            db.add(
                QuizQuestion(
                    quiz_id=q.id,
                    question_text="SI unit of power of a lens is?",
                    options_json=["Watt", "Dioptre", "Newton", "Joule"],
                    correct_index=1,
                    explanation="Power P = 1/f (in metres) has unit Dioptre (D).",
                )
            )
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


def test_student_homework_materials_quiz_and_doubts(client: TestClient):
    sh = _login_headers(client, "9820010006", "sf-student")
    sd = client.get("/api/v1/dashboard/student", headers=sh).json()["data"]
    sid = sd["student_id"]

    # Homework list + submit
    hws = client.get(f"/api/v1/homework/student/{sid}", headers=sh).json()["data"]
    assert len(hws) >= 1
    sub = client.post(
        f"/api/v1/homework/{hws[0]['id']}/submit",
        headers=sh,
        json={"text_answer": "Completed all 10 numericals in notebook."},
    )
    assert sub.status_code == 201
    assert sub.json()["data"]["submission_status"] == "submitted"

    # Study materials
    mats = client.get(f"/api/v1/materials/student/{sid}", headers=sh)
    assert mats.status_code == 200
    assert len(mats.json()["data"]) >= 1

    # Quiz: ensure correct_index is NOT leaked in GET, and attempt grades accurately
    quizzes = client.get(f"/api/v1/quizzes/student/{sid}", headers=sh).json()["data"]
    assert len(quizzes) >= 1
    q_detail = client.get(f"/api/v1/quizzes/{quizzes[0]['id']}", headers=sh).json()["data"]
    assert "correct_index" not in q_detail["questions"][0]

    q_id = q_detail["questions"][0]["id"]
    attempt = client.post(
        f"/api/v1/quizzes/{quizzes[0]['id']}/attempt",
        headers=sh,
        json={"answers": {q_id: 1}},
    )
    assert attempt.status_code == 200
    assert attempt.json()["data"]["score"] == 1
    assert attempt.json()["data"]["accuracy_pct"] == 100.0

    # Doubts
    d_res = client.post(
        "/api/v1/doubts",
        headers=sh,
        json={"subject_name": "Physics", "question": "When is focal length negative for a mirror?"},
    )
    assert d_res.status_code == 201
    doubts = client.get(f"/api/v1/doubts/student/{sid}", headers=sh).json()["data"]
    assert len(doubts) >= 1
