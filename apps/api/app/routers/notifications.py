from __future__ import annotations

from datetime import UTC, datetime
from urllib.parse import urlparse

import jwt
from fastapi import APIRouter, BackgroundTasks, Depends, Query, Request, WebSocket, WebSocketDisconnect
from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from app.core.database import SessionLocal, get_db
from app.core.deps import AuthContext, get_auth_context, require_roles, write_audit
from app.core.exceptions import AppError
from app.core.responses import ok
from app.core.security import decode_access_token
from app.models import AuthSession, BatchSubject, DevicePushToken, Notification, StaffProfile, User
from app.schemas import NotificationPreferencesPayload, RegisterDevicePayload, SendNotificationPayload
from app.services.notifications import (
    dispatch_notifications,
    get_or_create_preferences,
    resolve_audience_users,
    serialize_notification,
    serialize_preferences,
    ws_manager,
)

router = APIRouter(prefix="/api/v1/notifications", tags=["Notifications"])


@router.post("/register-device")
def register_device(
    payload: RegisterDevicePayload,
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    now = datetime.now(UTC)
    existing = db.scalar(
        select(DevicePushToken).where(DevicePushToken.expo_push_token == payload.device_token)
    )
    if existing:
        if existing.user_id != ctx.user.id and existing.is_active:
            raise AppError(409, "PUSH_TOKEN_IN_USE", "Push token is already registered to another active session.")
        existing.user_id = ctx.user.id
        existing.platform = payload.platform
        existing.device_name = payload.device_name or existing.device_name
        existing.device_id = payload.device_id or existing.device_id
        existing.token_type = payload.token_type
        existing.is_active = True
        existing.last_seen_at = now
        existing.updated_at = now
        token_row = existing
    else:
        token_row = DevicePushToken(
            user_id=ctx.user.id,
            expo_push_token=payload.device_token,
            platform=payload.platform,
            device_name=payload.device_name,
            device_id=payload.device_id or f"{payload.platform}-device",
            token_type=payload.token_type,
            is_active=True,
            last_seen_at=now,
            updated_at=now,
        )
        db.add(token_row)
    db.commit()
    return ok({"registered": True, "id": token_row.id}, request)


@router.get("")
def list_notifications(
    request: Request,
    unread_only: bool = Query(default=False),
    category: str | None = Query(default=None),
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    stmt = select(Notification).where(Notification.user_id == ctx.user.id)
    count_stmt = select(func.count(Notification.id)).where(Notification.user_id == ctx.user.id)

    if unread_only:
        stmt = stmt.where(Notification.read_at.is_(None))
        count_stmt = count_stmt.where(Notification.read_at.is_(None))
    if category and category != "all":
        stmt = stmt.where(Notification.category == category)
        count_stmt = count_stmt.where(Notification.category == category)

    rows = db.scalars(stmt.order_by(Notification.created_at.desc()).offset(offset).limit(limit)).all()
    total = db.scalar(count_stmt) or 0
    unread = (
        db.scalar(
            select(func.count(Notification.id)).where(
                Notification.user_id == ctx.user.id, Notification.read_at.is_(None)
            )
        )
        or 0
    )
    return ok(
        {
            "items": [serialize_notification(n) for n in rows],
            "total": int(total),
            "unread_count": int(unread),
        },
        request,
    )


@router.get("/unread-count")
def get_unread_count(
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    unread = (
        db.scalar(
            select(func.count(Notification.id)).where(
                Notification.user_id == ctx.user.id, Notification.read_at.is_(None)
            )
        )
        or 0
    )
    return ok({"unread_count": int(unread)}, request)


@router.patch("/{notification_id}/read")
async def mark_read(
    notification_id: str,
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    notif = db.get(Notification, notification_id)
    if not notif or notif.user_id != ctx.user.id:
        raise AppError(404, "NOTIFICATION_NOT_FOUND", "Notification not found.")
    if notif.read_at is None:
        notif.read_at = datetime.now(UTC)
        db.commit()
    unread = (
        db.scalar(
            select(func.count(Notification.id)).where(
                Notification.user_id == ctx.user.id, Notification.read_at.is_(None)
            )
        )
        or 0
    )
    await ws_manager.send_json_to_user(ctx.user.id, {"type": "notification.unread_count", "unread_count": int(unread)})
    return ok({"id": notif.id, "unread_count": int(unread)}, request)


@router.patch("/read-all")
@router.post("/mark-all-read")
async def mark_all_read(
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    db.execute(
        update(Notification)
        .where(Notification.user_id == ctx.user.id, Notification.read_at.is_(None))
        .values(read_at=datetime.now(UTC))
    )
    db.commit()
    await ws_manager.send_json_to_user(ctx.user.id, {"type": "notification.unread_count", "unread_count": 0})
    return ok({"marked_all": True, "unread_count": 0}, request)


@router.delete("/{notification_id}")
async def delete_notification(
    notification_id: str,
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    notif = db.get(Notification, notification_id)
    if not notif or notif.user_id != ctx.user.id:
        raise AppError(404, "NOTIFICATION_NOT_FOUND", "Notification not found.")
    db.delete(notif)
    db.commit()
    unread = (
        db.scalar(
            select(func.count(Notification.id)).where(
                Notification.user_id == ctx.user.id, Notification.read_at.is_(None)
            )
        )
        or 0
    )
    await ws_manager.send_json_to_user(ctx.user.id, {"type": "notification.unread_count", "unread_count": int(unread)})
    return ok({"deleted": True, "unread_count": int(unread)}, request)


@router.delete("")
async def clear_all_notifications(
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    db.execute(delete(Notification).where(Notification.user_id == ctx.user.id))
    db.commit()
    await ws_manager.send_json_to_user(ctx.user.id, {"type": "notification.unread_count", "unread_count": 0})
    return ok({"cleared": True, "unread_count": 0}, request)


@router.get("/preferences")
def get_preferences(
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    pref = get_or_create_preferences(db, ctx.user.id)
    db.commit()
    return ok(serialize_preferences(pref), request)


@router.put("/preferences")
def update_preferences(
    payload: NotificationPreferencesPayload,
    request: Request,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    pref = get_or_create_preferences(db, ctx.user.id)
    for field, value in payload.model_dump().items():
        setattr(pref, field, value)
    db.commit()
    return ok(serialize_preferences(pref), request)


@router.post("/send")
def send_notification(
    payload: SendNotificationPayload,
    request: Request,
    background_tasks: BackgroundTasks,
    ctx: AuthContext = Depends(require_roles("owner", "admin", "accountant", "receptionist", "teacher")),
    db: Session = Depends(get_db),
):
    # Teachers can only target batches they are assigned to
    if ctx.role_code == "teacher":
        if payload.audience_type != "batches" or not payload.batch_ids:
            raise AppError(403, "FORBIDDEN", "Teachers can only send notifications to their assigned batches.")
        sp = db.scalar(select(StaffProfile).where(StaffProfile.user_id == ctx.user.id))
        assigned_ids = set(
            db.scalars(select(BatchSubject.batch_id).where(BatchSubject.teacher_staff_id == (sp.id if sp else ""))).all()
        )
        if not set(payload.batch_ids).issubset(assigned_ids):
            raise AppError(403, "FORBIDDEN", "You are not assigned to one or more selected batches.")

    if payload.attachment_url:
        parsed_att = urlparse(payload.attachment_url.strip())
        if parsed_att.scheme.lower() not in ("http", "https") or not parsed_att.netloc:
            raise AppError(422, "INVALID_URL", "Attachment URL must be a valid http or https link.")

    recipients = resolve_audience_users(
        db,
        payload.audience_type,
        batch_ids=payload.batch_ids,
        grade_ids=payload.grade_ids,
        user_ids=payload.user_ids,
    )
    created = dispatch_notifications(
        db,
        title=payload.title,
        body=payload.message,
        category=payload.notification_type,
        severity=payload.severity,
        recipients=recipients,
        sender_id=ctx.user.id,
        sender_name=ctx.user.full_name,
        sender_role=ctx.role_code,
        batch_id=payload.batch_ids[0] if len(payload.batch_ids) == 1 else None,
        entity_type=payload.reference_type or payload.notification_type,
        entity_id=payload.reference_id,
        attachment_url=payload.attachment_url,
        background_tasks=background_tasks,
    )
    write_audit(
        db,
        actor=ctx.user,
        actor_role=ctx.role_code,
        action="notification.send",
        entity_type="notification",
        entity_id=created[0].id if created else None,
        request=request,
        after_json={"audience_type": payload.audience_type, "recipients_count": len(created)},
    )
    db.commit()
    return ok({"sent_count": len(created)}, request)


@router.websocket("/ws")
async def notifications_ws(websocket: WebSocket, token: str = Query(...)):
    db = SessionLocal()
    user_id: str | None = None
    try:
        try:
            claims = decode_access_token(token)
        except jwt.PyJWTError:
            await websocket.close(code=1008)
            return

        user_id = claims.get("sub")
        sid = claims.get("sid")
        user = db.get(User, user_id) if user_id else None
        session = db.get(AuthSession, sid) if sid else None
        if not user or user.status != "active" or not session or session.revoked_at is not None:
            await websocket.close(code=1008)
            return

        unread = (
            db.scalar(
                select(func.count(Notification.id)).where(
                    Notification.user_id == user.id, Notification.read_at.is_(None)
                )
            )
            or 0
        )
    finally:
        db.close()

    assert user_id is not None
    await ws_manager.connect(user_id, websocket)
    try:
        await websocket.send_json({"type": "notification.connected", "unread_count": int(unread)})
        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_text("pong")
    except WebSocketDisconnect:
        ws_manager.disconnect(user_id, websocket)
    except Exception:
        ws_manager.disconnect(user_id, websocket)
