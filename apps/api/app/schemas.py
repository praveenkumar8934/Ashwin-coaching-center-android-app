from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class OtpRequestPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    phone: str = Field(min_length=10, max_length=20)
    purpose: Literal["login", "password_reset"] = "login"


class OtpVerifyPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    phone: str = Field(min_length=10, max_length=20)
    code: str = Field(pattern=r"^\d{6}$")
    device_id: str = Field(min_length=4, max_length=120)
    device_name: str = Field(default="Android Device", max_length=150)
    client_type: Literal["mobile", "web"] = "mobile"


class GoogleLoginPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id_token: str = Field(min_length=20, max_length=4096)
    device_id: str = Field(min_length=4, max_length=120)
    device_name: str = Field(default="Android Device", max_length=150)
    client_type: Literal["mobile", "web"] = "mobile"


class RefreshPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    refresh_token: str = Field(min_length=16, max_length=256)
    device_id: str = Field(min_length=4, max_length=120)


class LogoutPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    refresh_token: str | None = None
    push_token: str | None = None


class PushTokenPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    expo_push_token: str = Field(min_length=10, max_length=255)
    device_id: str = Field(min_length=4, max_length=120)
    platform: Literal["android", "ios"] = "android"


class PushTokenDeletePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    expo_push_token: str = Field(min_length=10, max_length=255)


class ProfileUpdatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    full_name: str | None = Field(default=None, min_length=2, max_length=150)
    email: EmailStr | None = None
    preferred_language: Literal["en", "hi"] | None = None


class RegisterDevicePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    device_token: str = Field(min_length=10, max_length=255)
    platform: Literal["android", "ios", "web"] = "android"
    device_name: str | None = Field(default=None, max_length=120)
    device_id: str | None = Field(default=None, max_length=120)
    token_type: Literal["expo", "fcm"] = "expo"


class NotificationPreferencesPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    push_enabled: bool = True
    homework_enabled: bool = True
    assignment_enabled: bool = True
    announcement_enabled: bool = True
    exam_enabled: bool = True
    fee_enabled: bool = True
    timetable_enabled: bool = True
    result_enabled: bool = True


class SendNotificationPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str = Field(min_length=2, max_length=150)
    message: str = Field(min_length=2, max_length=2000)
    notification_type: str = Field(default="announcement", max_length=40)
    severity: Literal["info", "success", "warning", "urgent"] = "info"
    audience_type: Literal[
        "all_students",
        "all_parents",
        "all_teachers",
        "batches",
        "classes",
        "users",
        "all_users",
    ]
    batch_ids: list[str] = Field(default_factory=list)
    grade_ids: list[str] = Field(default_factory=list)
    user_ids: list[str] = Field(default_factory=list)
    reference_id: str | None = None
    reference_type: str | None = None
    attachment_url: str | None = None
