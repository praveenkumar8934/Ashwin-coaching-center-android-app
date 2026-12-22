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
