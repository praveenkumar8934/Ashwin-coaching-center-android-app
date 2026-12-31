from __future__ import annotations

from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_env: Literal["development", "staging", "production"] = "development"
    app_name: str = "CoachingOS"
    api_v1_prefix: str = "/api/v1"

    database_url: str = "sqlite:///./coachingos_test.db"

    jwt_secret_key: str = "dev-coachingos-neon-secret-key-replace-in-production-9f8e7d6c5b4a"
    jwt_algorithm: str = "HS256"
    jwt_access_ttl_minutes: int = 15
    refresh_token_ttl_days: int = 14
    otp_ttl_seconds: int = 300
    otp_max_attempts: int = 5
    otp_resend_seconds: int = 30

    razorpay_key_id: str = ""
    razorpay_key_secret: str = ""
    razorpay_webhook_secret: str = ""

    fcm_project_id: str = ""
    fcm_service_account_json: str = ""
    expo_access_token: str = ""
    google_client_ids: str = ""
    neon_auth_url: str = "https://ep-young-moon-bimq02du.neonauth.c-5.ap-southeast-1.aws.neon.tech/neondb/auth"
    gemini_api_key: str = ""
    openrouter_api_key: str = ""

    r2_endpoint: str = ""
    r2_access_key_id: str = ""
    r2_secret_access_key: str = ""
    r2_bucket_name: str = ""
    r2_public_url: str = ""

    resend_api_key: str = ""
    resend_from_email: str = "Ashwin Coaching Center <onboarding@resend.dev>"

    upstash_redis_rest_url: str = ""
    upstash_redis_rest_token: str = ""
    upstash_qstash_token: str = ""
    sentry_dsn: str = ""

    cors_allowed_origins: str = "http://localhost:3000,http://localhost:8081"
    seed_dev_data: bool = True

    @property
    def r2_enabled(self) -> bool:
        return bool(self.r2_endpoint and self.r2_access_key_id and self.r2_secret_access_key and self.r2_bucket_name)

    @property
    def redis_enabled(self) -> bool:
        return bool(self.upstash_redis_rest_url and self.upstash_redis_rest_token)

    @property
    def qstash_enabled(self) -> bool:
        return bool(self.upstash_qstash_token)

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip() for o in self.cors_allowed_origins.split(",") if o.strip()]

    @property
    def is_dev(self) -> bool:
        return self.app_env == "development"

    @property
    def razorpay_enabled(self) -> bool:
        return bool(self.razorpay_key_id and self.razorpay_key_secret)


@lru_cache
def get_settings() -> Settings:
    return Settings()
