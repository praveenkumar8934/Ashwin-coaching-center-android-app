from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.cache import cache_get_json, cache_set_json, rate_limit
from app.core.database import get_db
from app.core.exceptions import AppError
from app.core.responses import ok
from app.core.security import normalize_indian_phone
from app.models import (
    AcademicEvent,
    Announcement,
    Batch,
    Enquiry,
    GalleryItem,
    InstituteProfile,
    InstituteReview,
    Notification,
    Role,
    StaffProfile,
    Student,
    User,
    UserRole,
)

router = APIRouter(prefix="/api/v1/public", tags=["Public Website"])


class PublicEnquiryPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    student_name: str = Field(min_length=2, max_length=150)
    phone: str = Field(min_length=10, max_length=20)
    email: str | None = Field(default=None, max_length=255)
    target_grade: str = Field(min_length=1, max_length=60)
    school_name: str | None = Field(default=None, max_length=180)


@router.get("/reviews")
def get_public_reviews(request: Request, response: Response, db: Session = Depends(get_db)):
    response.headers["Cache-Control"] = "public, max-age=15, s-maxage=30, stale-while-revalidate=60"
    cached = cache_get_json("public:reviews")
    if cached is not None:
        return ok(cached, request)
    rows = db.scalars(
        select(InstituteReview)
        .where(InstituteReview.is_published.is_(True))
        .order_by(InstituteReview.created_at.desc())
        .limit(30)
    ).all()
    data = [
        {
            "id": r.id,
            "name": r.author_name,
            "role": f"{r.author_role.title()} ({r.class_label})" if r.class_label else r.author_role.title(),
            "rating": r.rating,
            "quote": r.comment,
            "created_at": r.created_at.isoformat().replace("+00:00", "Z"),
        }
        for r in rows
    ]
    cache_set_json("public:reviews", data, ttl_seconds=30)
    return ok(data, request)


@router.get("/site-data")
def get_public_site_data(request: Request, response: Response, db: Session = Depends(get_db)):
    response.headers["Cache-Control"] = "public, max-age=30, s-maxage=120, stale-while-revalidate=300"
    cached = cache_get_json("public:site_data")
    if cached is not None:
        return ok(cached, request)
    inst = db.get(InstituteProfile, 1)
    total_students = db.scalar(select(func.count(Student.id)).where(Student.status == "active")) or 0
    total_teachers = db.scalar(select(func.count(StaffProfile.id)).where(StaffProfile.is_teacher.is_(True), StaffProfile.status == "active")) or 0

    batch_rows = db.execute(
        select(Batch, StaffProfile, User)
        .outerjoin(StaffProfile, StaffProfile.id == Batch.primary_teacher_id)
        .outerjoin(User, User.id == StaffProfile.user_id)
        .where(Batch.status == "active")
        .order_by(Batch.name.asc())
    ).all()

    batches = [
        {
            "id": b.id,
            "name": b.name,
            "code": b.code,
            "grade_name": b.grade_name,
            "batch_type": b.batch_type,
            "teacher_name": u.full_name if u else "Expert Faculty",
        }
        for b, _sp, u in batch_rows
    ]

    gallery = [
        {
            "id": g.id,
            "title": g.title,
            "category": g.category,
            "image_url": g.image_url,
            "caption": g.caption,
        }
        for g in db.scalars(select(GalleryItem).order_by(GalleryItem.created_at.desc()).limit(12)).all()
    ]

    announcements = [
        {
            "id": a.id,
            "title": a.title,
            "body": a.body,
            "priority": a.priority,
            "published_at": a.published_at.isoformat().replace("+00:00", "Z"),
        }
        for a in db.scalars(select(Announcement).order_by(Announcement.published_at.desc()).limit(6)).all()
    ]

    events = [
        {
            "id": e.id,
            "title": e.title,
            "event_type": e.event_type,
            "event_date": e.event_date.isoformat(),
            "description": e.description,
        }
        for e in db.scalars(select(AcademicEvent).where(AcademicEvent.event_date >= date.today()).order_by(AcademicEvent.event_date.asc()).limit(6)).all()
    ]

    site_payload = {
        "institute": {
            "name": inst.name if inst else "Ashwin Coaching Center",
            "short_code": inst.short_code if inst else "ACC",
            "support_phone": inst.support_phone if inst else "+919820000000",
            "email": inst.email if inst else "admissions@ashwincoaching.in",
            "address": inst.address if inst and inst.address else "Main Road, Academic Campus",
        },
        "stats": {
            "active_students": int(total_students),
            "total_teachers": int(total_teachers),
            "active_batches": len(batches),
        },
        "batches": batches,
        "gallery": gallery,
        "announcements": announcements,
        "events": events,
    }
    cache_set_json("public:site_data", site_payload, ttl_seconds=60)
    return ok(site_payload, request)


@router.post("/enquiry", status_code=201)
def submit_public_enquiry(
    payload: PublicEnquiryPayload,
    request: Request,
    _: None = Depends(rate_limit("public_enquiry", 10, 300)),
    db: Session = Depends(get_db),
):
    norm_phone = normalize_indian_phone(payload.phone)
    if not norm_phone:
        raise AppError(422, "INVALID_PHONE", "Please enter a valid 10-digit Indian mobile number.")

    enq = Enquiry(
        student_name=payload.student_name.strip(),
        phone=norm_phone,
        email=payload.email.strip().lower() if payload.email and payload.email.strip() else None,
        target_grade=payload.target_grade.strip(),
        school_name=payload.school_name.strip() if payload.school_name and payload.school_name.strip() else None,
        status="new",
    )
    db.add(enq)
    db.flush()

    admin_user_ids = db.scalars(
        select(UserRole.user_id)
        .join(Role, Role.id == UserRole.role_id)
        .where(Role.code.in_(["owner", "admin"]), UserRole.is_active.is_(True))
    ).all()
    for uid in admin_user_ids:
        db.add(
            Notification(
                user_id=uid,
                title="New Website Admission Enquiry",
                body=f"{enq.student_name} ({enq.target_grade}) submitted an enquiry from the website.",
                category="announcement",
                severity="info",
                entity_type="enquiry",
                entity_id=enq.id,
            )
        )

    db.commit()
    return ok({"id": enq.id, "message": "Enquiry submitted! Our admissions team will contact you shortly."}, request)
