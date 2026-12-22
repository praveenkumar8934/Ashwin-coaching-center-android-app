from __future__ import annotations

from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import AuthContext, get_auth_context
from app.core.exceptions import AppError
from app.core.responses import ok
from app.models import Notification

router = APIRouter(prefix="/api/v1/notifications", tags=["Notifications"])


@router.get("")
def list_notifications(
    request: Request,
    unread_only: bool = Query(default=False),
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
):
    stmt = select(Notification).where(Notification.user_id == ctx.user.id)
    if unread_only:
        stmt = stmt.where(Notification.read_at.is_(None))
    rows = db.scalars(stmt.order_by(Notification.created_at.desc()).limit(50)).all()
    unread = (
        db.scalar(
            select(func.count(Notification.id)).where(Notification.user_id == ctx.user.id, Notification.read_at.is_(None))
        )
        or 0
    )
    return ok(
        {
            "items": [
                {
                    "id": n.id,
                    "title": n.title,
                    "body": n.body,
                    "category": n.category,
                    "severity": n.severity,
                    "entity_type": n.entity_type,
                    "entity_id": n.entity_id,
                    "student_id": n.student_id,
                    "read_at": n.read_at.isoformat().replace("+00:00", "Z") if n.read_at else None,
                    "created_at": n.created_at.isoformat().replace("+00:00", "Z"),
                }
                for n in rows
            ],
            "unread_count": int(unread),
        },
        request,
    )


@router.patch("/{notification_id}/read")
def mark_read(notification_id: str, request: Request, ctx: AuthContext = Depends(get_auth_context), db: Session = Depends(get_db)):
    notif = db.get(Notification, notification_id)
    if not notif or notif.user_id != ctx.user.id:
        raise AppError(404, "NOTIFICATION_NOT_FOUND", "Notification not found.")
    if notif.read_at is None:
        notif.read_at = datetime.now(UTC)
        db.commit()
    return ok({"id": notif.id}, request)


@router.post("/mark-all-read")
def mark_all_read(request: Request, ctx: AuthContext = Depends(get_auth_context), db: Session = Depends(get_db)):
    db.execute(
        update(Notification)
        .where(Notification.user_id == ctx.user.id, Notification.read_at.is_(None))
        .values(read_at=datetime.now(UTC))
    )
    db.commit()
    return ok({"marked_all": True}, request)
