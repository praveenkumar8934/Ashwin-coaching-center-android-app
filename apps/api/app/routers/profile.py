from __future__ import annotations

from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import AuthContext, get_auth_context, serialize_user
from app.core.responses import ok
from app.models import DevicePushToken
from app.schemas import ProfileUpdatePayload, PushTokenDeletePayload, PushTokenPayload

router = APIRouter(prefix="/api/v1", tags=["Profile & Push Tokens"])


@router.patch("/profile")
def update_profile(
    payload: ProfileUpdatePayload,
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    if payload.full_name is not None:
        ctx.user.full_name = payload.full_name.strip()
    if payload.email is not None:
        ctx.user.email = payload.email.lower().strip()
    if payload.preferred_language is not None:
        ctx.user.preferred_language = payload.preferred_language
    db.commit()
    return ok(serialize_user(db, ctx.user), request)


@router.post("/users/me/push-tokens")
def register_push_token(
    payload: PushTokenPayload,
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    existing = db.scalar(select(DevicePushToken).where(DevicePushToken.expo_push_token == payload.expo_push_token))
    now = datetime.now(UTC)
    if existing:
        existing.user_id = ctx.user.id
        existing.device_id = payload.device_id
        existing.platform = payload.platform
        existing.is_active = True
        existing.last_seen_at = now
    else:
        db.add(
            DevicePushToken(
                user_id=ctx.user.id,
                expo_push_token=payload.expo_push_token,
                device_id=payload.device_id,
                platform=payload.platform,
                is_active=True,
                last_seen_at=now,
            )
        )
    db.commit()
    return ok({"registered": True}, request)


@router.delete("/users/me/push-tokens")
def unregister_push_token(
    payload: PushTokenDeletePayload,
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    existing = db.scalar(
        select(DevicePushToken).where(
            DevicePushToken.expo_push_token == payload.expo_push_token,
            DevicePushToken.user_id == ctx.user.id,
        )
    )
    if existing:
        existing.is_active = False
        db.commit()
    return ok({"removed": True}, request)
