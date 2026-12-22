from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.core.responses import ok
from app.models import AppVersion, InstituteProfile

router = APIRouter(tags=["Health & Config"])


@router.get("/health/live")
def health_live(request: Request):
    return ok({"status": "alive"}, request)


@router.get("/health/ready")
@router.get("/api/v1/health")
def health_ready(request: Request, db: Session = Depends(get_db)):
    db.execute(text("SELECT 1"))
    settings = get_settings()
    return ok(
        {
            "status": "ready",
            "service": settings.app_name,
            "env": settings.app_env,
            "database": db.get_bind().dialect.name,
            "version": "0.1.0",
        },
        request,
    )


@router.get("/api/v1/app/config")
def app_config(request: Request, db: Session = Depends(get_db)):
    settings = get_settings()
    inst = db.get(InstituteProfile, 1)
    ver = db.scalar(select(AppVersion).where(AppVersion.platform == "android"))
    return ok(
        {
            "app_name": "Ashwin Coaching Center",
            "institute_name": inst.name if inst else "Ashwin Coaching Center",
            "min_supported_version": ver.min_supported_version if ver else "1.0.0",
            "latest_version": ver.latest_version if ver else "1.0.0",
            "force_update": ver.force_update if ver else False,
            "otp_login_enabled": True,
            "password_login_enabled": False,
            "payment_provider": "razorpay",
            "razorpay_enabled": settings.razorpay_enabled,
            "support_phone": inst.support_phone if inst else "+919820000000",
        },
        request,
    )
