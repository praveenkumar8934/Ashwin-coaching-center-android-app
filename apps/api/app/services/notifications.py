from __future__ import annotations

import asyncio
import json
import logging
import time
from collections import defaultdict
from datetime import UTC, datetime
from typing import Any

import httpx
from fastapi import BackgroundTasks, WebSocket
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import SessionLocal
from app.models import (
    BatchSubject,
    DevicePushToken,
    Guardian,
    Notification,
    NotificationDeliveryLog,
    NotificationPreference,
    Role,
    StaffProfile,
    Student,
    StudentGuardian,
    User,
    UserRole,
)

logger = logging.getLogger(__name__)

EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"
ONESIGNAL_API_URL = "https://api.onesignal.com/notifications"
RESEND_API_URL = "https://api.resend.com/emails"
EMAIL_CATEGORIES = {"announcement", "fee_reminder", "payment_confirmation", "result", "emergency", "urgent"}


class ConnectionManager:
    """In-memory WebSocket connection registry keyed by user_id for real-time in-app alerts."""

    def __init__(self) -> None:
        self._connections: dict[str, set[WebSocket]] = defaultdict(set)

    async def connect(self, user_id: str, websocket: WebSocket) -> None:
        await websocket.accept()
        self._connections[user_id].add(websocket)

    def disconnect(self, user_id: str, websocket: WebSocket) -> None:
        conns = self._connections.get(user_id)
        if not conns:
            return
        conns.discard(websocket)
        if not conns:
            self._connections.pop(user_id, None)

    async def send_json_to_user(self, user_id: str, payload: dict[str, Any]) -> int:
        conns = list(self._connections.get(user_id, ()))
        if not conns:
            return 0
        delivered = 0
        dead: list[WebSocket] = []
        for ws in conns:
            try:
                await ws.send_json(payload)
                delivered += 1
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(user_id, ws)
        return delivered


ws_manager = ConnectionManager()


def serialize_notification(n: Notification) -> dict[str, Any]:
    return {
        "id": n.id,
        "title": n.title,
        "body": n.body,
        "category": n.category,
        "severity": n.severity,
        "sender_id": n.sender_id,
        "sender_name": n.sender_name,
        "sender_role": n.sender_role,
        "recipient_role": n.recipient_role,
        "batch_id": n.batch_id,
        "attachment_url": n.attachment_url,
        "entity_type": n.entity_type,
        "entity_id": n.entity_id,
        "student_id": n.student_id,
        "is_read": n.read_at is not None,
        "read_at": n.read_at.isoformat().replace("+00:00", "Z") if n.read_at else None,
        "created_at": n.created_at.isoformat().replace("+00:00", "Z"),
    }


def serialize_preferences(p: NotificationPreference) -> dict[str, Any]:
    return {
        "push_enabled": p.push_enabled,
        "homework_enabled": p.homework_enabled,
        "assignment_enabled": p.assignment_enabled,
        "announcement_enabled": p.announcement_enabled,
        "exam_enabled": p.exam_enabled,
        "fee_enabled": p.fee_enabled,
        "timetable_enabled": p.timetable_enabled,
        "result_enabled": p.result_enabled,
    }


def get_or_create_preferences(db: Session, user_id: str) -> NotificationPreference:
    pref = db.scalar(select(NotificationPreference).where(NotificationPreference.user_id == user_id))
    if pref:
        return pref
    pref = NotificationPreference(user_id=user_id)
    db.add(pref)
    db.flush()
    return pref


def is_category_enabled(pref: NotificationPreference, category: str, severity: str) -> bool:
    if severity == "urgent" or category in ("emergency", "urgent"):
        return True
    if category in ("homework",):
        return pref.homework_enabled
    if category in ("assignment", "assignment_submission"):
        return pref.assignment_enabled
    if category in ("announcement", "general", "holiday", "event", "material"):
        return pref.announcement_enabled
    if category in ("exam", "exam_schedule"):
        return pref.exam_enabled
    if category in ("fee_reminder", "fee_update", "payment_confirmation"):
        return pref.fee_enabled
    if category in ("timetable", "class_cancelled", "schedule_update"):
        return pref.timetable_enabled
    if category in ("result", "exam_result"):
        return pref.result_enabled
    return True


def resolve_batch_student_and_parent_users(db: Session, batch_id: str) -> list[tuple[str, str, str | None]]:
    """Return unique (user_id, recipient_role, student_id) for active students & their guardians in a batch."""
    students = db.scalars(
        select(Student).where(Student.batch_id == batch_id, Student.status == "active")
    ).all()
    recipients: list[tuple[str, str, str | None]] = []
    seen: set[tuple[str, str | None]] = set()
    for st in students:
        if st.user_id and (st.user_id, st.id) not in seen:
            seen.add((st.user_id, st.id))
            recipients.append((st.user_id, "student", st.id))
        links = db.scalars(select(StudentGuardian).where(StudentGuardian.student_id == st.id)).all()
        for link in links:
            g = db.get(Guardian, link.guardian_id)
            if g and g.user_id and (g.user_id, st.id) not in seen:
                seen.add((g.user_id, st.id))
                recipients.append((g.user_id, "parent", st.id))
    return recipients


def resolve_grade_student_and_parent_users(db: Session, grade_id: str) -> list[tuple[str, str, str | None]]:
    students = db.scalars(
        select(Student).where(Student.grade_id == grade_id, Student.status == "active")
    ).all()
    recipients: list[tuple[str, str, str | None]] = []
    seen: set[tuple[str, str | None]] = set()
    for st in students:
        if st.user_id and (st.user_id, st.id) not in seen:
            seen.add((st.user_id, st.id))
            recipients.append((st.user_id, "student", st.id))
        links = db.scalars(select(StudentGuardian).where(StudentGuardian.student_id == st.id)).all()
        for link in links:
            g = db.get(Guardian, link.guardian_id)
            if g and g.user_id and (g.user_id, st.id) not in seen:
                seen.add((g.user_id, st.id))
                recipients.append((g.user_id, "parent", st.id))
    return recipients


def resolve_batch_teacher_users(db: Session, batch_id: str) -> list[tuple[str, str, str | None]]:
    assignments = db.scalars(select(BatchSubject).where(BatchSubject.batch_id == batch_id)).all()
    recipients: list[tuple[str, str, str | None]] = []
    seen: set[str] = set()
    for a in assignments:
        if not a.teacher_staff_id:
            continue
        sp = db.get(StaffProfile, a.teacher_staff_id)
        if sp and sp.user_id and sp.user_id not in seen:
            seen.add(sp.user_id)
            recipients.append((sp.user_id, "teacher", None))
    return recipients


def resolve_audience_users(
    db: Session,
    audience_type: str,
    batch_ids: list[str] | None = None,
    grade_ids: list[str] | None = None,
    user_ids: list[str] | None = None,
) -> list[tuple[str, str, str | None]]:
    recipients: list[tuple[str, str, str | None]] = []
    seen: set[tuple[str, str | None]] = set()

    def _add(uid: str | None, role: str, sid: str | None = None) -> None:
        if uid and (uid, sid) not in seen:
            seen.add((uid, sid))
            recipients.append((uid, role, sid))

    if audience_type in ("all_students", "all_users"):
        for st in db.scalars(select(Student).where(Student.status == "active")).all():
            _add(st.user_id, "student", st.id)

    if audience_type in ("all_parents", "all_users"):
        for g in db.scalars(select(Guardian)).all():
            _add(g.user_id, "parent", None)

    if audience_type in ("all_teachers", "all_users"):
        teacher_rows = db.execute(
            select(User.id, Role.code)
            .join(UserRole, UserRole.user_id == User.id)
            .join(Role, Role.id == UserRole.role_id)
            .where(User.status == "active", Role.code == "teacher")
        ).all()
        for uid, role_code in teacher_rows:
            _add(uid, role_code, None)

    if audience_type == "all_users":
        staff_rows = db.execute(
            select(User.id, Role.code)
            .join(UserRole, UserRole.user_id == User.id)
            .join(Role, Role.id == UserRole.role_id)
            .where(User.status == "active", Role.code.in_(["admin", "accountant", "receptionist"]))
        ).all()
        for uid, role_code in staff_rows:
            _add(uid, role_code, None)

    if audience_type == "batches":
        for bid in batch_ids or []:
            for item in resolve_batch_student_and_parent_users(db, bid):
                _add(item[0], item[1], item[2])

    if audience_type == "classes":
        for gid in grade_ids or []:
            for item in resolve_grade_student_and_parent_users(db, gid):
                _add(item[0], item[1], item[2])

    if audience_type == "users":
        for uid in user_ids or []:
            u = db.get(User, uid)
            if u and u.status == "active":
                _add(u.id, "user", None)

    return recipients


async def _deliver_realtime_and_push(
    notifications_payload: list[dict[str, Any]],
    unread_counts: dict[str, int],
) -> None:
    """Async background task: push over WebSockets + Expo Push API with retry and token cleanup."""
    # 1. Instant WebSocket delivery to connected clients
    for item in notifications_payload:
        uid = item["user_id"]
        await ws_manager.send_json_to_user(
            uid,
            {
                "type": "notification.new",
                "notification": item["serialized"],
                "unread_count": unread_counts.get(uid, 1),
            },
        )

    # 2. Push notification delivery (Expo Push API -> FCM/APNs)
    user_ids = list({item["user_id"] for item in notifications_payload})
    if not user_ids:
        return

    db = SessionLocal()
    try:
        settings = get_settings()
        tokens = db.scalars(
            select(DevicePushToken).where(
                DevicePushToken.user_id.in_(user_ids),
                DevicePushToken.is_active.is_(True),
            )
        ).all()

        tokens_by_user: dict[str, list[DevicePushToken]] = defaultdict(list)
        for tok in tokens:
            tokens_by_user[tok.user_id].append(tok)

        messages: list[tuple[dict[str, Any], DevicePushToken, str]] = []
        for item in notifications_payload:
            if not item["push_allowed"]:
                db.add(
                    NotificationDeliveryLog(
                        notification_id=item["id"],
                        user_id=item["user_id"],
                        channel="expo_push",
                        status="skipped_pref",
                    )
                )
                continue
            for tok in tokens_by_user.get(item["user_id"], []):
                if not (tok.expo_push_token.startswith("ExponentPushToken[") or tok.expo_push_token.startswith("ExpoPushToken[")):
                    continue
                messages.append(
                    (
                        {
                            "to": tok.expo_push_token,
                            "sound": "default",
                            "channelId": "default",
                            "title": item["serialized"]["title"],
                            "body": item["serialized"]["body"],
                            "priority": "high",
                            "data": {
                                "notification_id": item["id"],
                                "category": item["serialized"]["category"],
                                "entity_type": item["serialized"]["entity_type"],
                                "entity_id": item["serialized"]["entity_id"],
                                "student_id": item["serialized"]["student_id"],
                                "attachment_url": item["serialized"]["attachment_url"],
                            },
                        },
                        tok,
                        item["id"],
                    )
                )

        if messages:
            headers = {"Content-Type": "application/json", "Accept": "application/json"}
            if settings.expo_access_token:
                headers["Authorization"] = f"Bearer {settings.expo_access_token}"

            # Send in chunks of 100 with 1 retry on transient error
            async with httpx.AsyncClient(timeout=10.0) as client:
                for i in range(0, len(messages), 100):
                    chunk = messages[i : i + 100]
                    payload_batch = [m[0] for m in chunk]
                    resp_data: list[dict[str, Any]] | None = None
                    last_err: str | None = None

                    for attempt in range(2):
                        try:
                            resp = await client.post(EXPO_PUSH_URL, json=payload_batch, headers=headers)
                            if resp.status_code < 500:
                                body = resp.json()
                                resp_data = body.get("data") if isinstance(body, dict) else None
                                break
                            last_err = f"HTTP {resp.status_code}"
                        except Exception as exc:
                            last_err = str(exc)
                        if attempt == 0:
                            await asyncio.sleep(0.5)

                    for idx, (_msg, tok, notif_id) in enumerate(chunk):
                        ticket = resp_data[idx] if resp_data and idx < len(resp_data) else None
                        if ticket and ticket.get("status") == "ok":
                            db.add(
                                NotificationDeliveryLog(
                                    notification_id=notif_id,
                                    user_id=tok.user_id,
                                    channel="expo_push",
                                    status="sent",
                                    provider_message_id=ticket.get("id"),
                                )
                            )
                        else:
                            err_code = (ticket or {}).get("details", {}).get("error") if isinstance(ticket, dict) else None
                            err_msg = (ticket or {}).get("message") if isinstance(ticket, dict) else last_err
                            if err_code in ("DeviceNotRegistered", "UNREGISTERED"):
                                tok.is_active = False
                                log_status = "token_deactivated"
                            else:
                                log_status = "failed"
                            db.add(
                                NotificationDeliveryLog(
                                    notification_id=notif_id,
                                    user_id=tok.user_id,
                                    channel="expo_push",
                                    status=log_status,
                                    error_message=err_msg or err_code or "Unknown push error",
                                )
                            )
        await _deliver_free_for_dev_channels(db, notifications_payload, settings)
        db.commit()
    except Exception as exc:
        logger.warning("Push delivery background task error: %s", exc)
    finally:
        db.close()


async def _deliver_free_for_dev_channels(
    db: Session,
    notifications_payload: list[dict[str, Any]],
    settings: Any,
) -> None:
    """Deliver notifications via free-for-dev providers: OneSignal (unlimited push) and Resend (3k emails/mo)."""
    use_onesignal = bool(settings.onesignal_app_id and settings.onesignal_rest_api_key)
    use_resend = bool(settings.resend_api_key)
    if not use_onesignal and not use_resend:
        return

    user_ids = list({item["user_id"] for item in notifications_payload})
    users_by_id = {
        u.id: u
        for u in db.scalars(select(User).where(User.id.in_(user_ids), User.status == "active")).all()
    }

    async with httpx.AsyncClient(timeout=10.0) as client:
        for item in notifications_payload:
            ser = item["serialized"]
            uid = item["user_id"]

            if use_onesignal and item["push_allowed"]:
                try:
                    resp = await client.post(
                        ONESIGNAL_API_URL,
                        headers={
                            "Authorization": f"Key {settings.onesignal_rest_api_key}",
                            "Content-Type": "application/json",
                        },
                        json={
                            "app_id": settings.onesignal_app_id,
                            "include_aliases": {"external_id": [uid]},
                            "target_channel": "push",
                            "headings": {"en": ser["title"]},
                            "contents": {"en": ser["body"]},
                            "data": {
                                "notification_id": item["id"],
                                "category": ser["category"],
                                "entity_type": ser["entity_type"],
                                "entity_id": ser["entity_id"],
                            },
                        },
                    )
                    ok_status = "sent" if resp.status_code < 300 else "failed"
                    db.add(
                        NotificationDeliveryLog(
                            notification_id=item["id"],
                            user_id=uid,
                            channel="onesignal",
                            status=ok_status,
                            provider_message_id=resp.json().get("id") if resp.status_code < 300 else None,
                            error_message=None if ok_status == "sent" else f"HTTP {resp.status_code}",
                        )
                    )
                except Exception as exc:
                    db.add(
                        NotificationDeliveryLog(
                            notification_id=item["id"],
                            user_id=uid,
                            channel="onesignal",
                            status="failed",
                            error_message=str(exc),
                        )
                    )

            user_obj = users_by_id.get(uid)
            if (
                use_resend
                and user_obj
                and user_obj.email
                and (ser["category"] in EMAIL_CATEGORIES or ser["severity"] == "urgent")
            ):
                try:
                    resp = await client.post(
                        RESEND_API_URL,
                        headers={
                            "Authorization": f"Bearer {settings.resend_api_key}",
                            "Content-Type": "application/json",
                        },
                        json={
                            "from": settings.resend_from_email,
                            "to": [user_obj.email],
                            "subject": ser["title"],
                            "text": f"{ser['title']}\n\n{ser['body']}\n\n— Ashwin Coaching Center",
                        },
                    )
                    ok_status = "sent" if resp.status_code < 300 else "failed"
                    db.add(
                        NotificationDeliveryLog(
                            notification_id=item["id"],
                            user_id=uid,
                            channel="resend_email",
                            status=ok_status,
                            provider_message_id=resp.json().get("id") if resp.status_code < 300 else None,
                            error_message=None if ok_status == "sent" else f"HTTP {resp.status_code}",
                        )
                    )
                except Exception as exc:
                    db.add(
                        NotificationDeliveryLog(
                            notification_id=item["id"],
                            user_id=uid,
                            channel="resend_email",
                            status="failed",
                            error_message=str(exc),
                        )
                    )


def dispatch_notifications(
    db: Session,
    *,
    title: str,
    body: str,
    category: str,
    recipients: list[tuple[str, str, str | None]],
    severity: str = "info",
    sender_id: str | None = None,
    sender_name: str | None = None,
    sender_role: str | None = None,
    batch_id: str | None = None,
    entity_type: str | None = None,
    entity_id: str | None = None,
    attachment_url: str | None = None,
    background_tasks: BackgroundTasks | None = None,
) -> list[Notification]:
    """Persist notifications in PostgreSQL and schedule real-time WS + push delivery."""
    if not recipients:
        return []

    seen: set[tuple[str, str | None]] = set()
    created: list[Notification] = []
    dispatch_items: list[dict[str, Any]] = []
    user_ids: set[str] = set()

    for user_id, recipient_role, student_id in recipients:
        if not user_id or (user_id, student_id) in seen:
            continue
        seen.add((user_id, student_id))
        user_ids.add(user_id)

        pref = get_or_create_preferences(db, user_id)
        cat_ok = is_category_enabled(pref, category, severity)
        if not cat_ok:
            continue

        notif = Notification(
            user_id=user_id,
            title=title[:150],
            body=body,
            category=category[:40],
            severity=severity,
            sender_id=sender_id,
            sender_name=sender_name,
            sender_role=sender_role,
            recipient_role=recipient_role,
            batch_id=batch_id,
            attachment_url=attachment_url,
            entity_type=entity_type,
            entity_id=entity_id,
            student_id=student_id,
        )
        db.add(notif)
        created.append(notif)
        dispatch_items.append(
            {
                "notif": notif,
                "user_id": user_id,
                "push_allowed": pref.push_enabled or severity == "urgent",
            }
        )

    if not created:
        return []

    db.flush()

    unread_counts: dict[str, int] = {}
    if user_ids:
        rows = db.execute(
            select(Notification.user_id, func.count(Notification.id))
            .where(Notification.user_id.in_(list(user_ids)), Notification.read_at.is_(None))
            .group_by(Notification.user_id)
        ).all()
        unread_counts = {uid: int(cnt) for uid, cnt in rows}

    payloads = [
        {
            "id": item["notif"].id,
            "user_id": item["user_id"],
            "push_allowed": item["push_allowed"],
            "serialized": serialize_notification(item["notif"]),
        }
        for item in dispatch_items
    ]

    if background_tasks is not None:
        background_tasks.add_task(_deliver_realtime_and_push, payloads, unread_counts)

    return created
