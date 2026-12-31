from __future__ import annotations

import logging
import time
from collections.abc import Callable
from typing import Any

from fastapi import BackgroundTasks
import httpx

from app.core.config import get_settings

logger = logging.getLogger("coachingos.resilience")


class CircuitBreaker:
    """In-process sliding circuit breaker for external third-party APIs."""

    def __init__(self, failure_threshold: int = 5, reset_seconds: int = 30) -> None:
        self.failure_threshold = failure_threshold
        self.reset_seconds = reset_seconds
        self._failures: dict[str, int] = {}
        self._opened_until: dict[str, float] = {}

    def allow_request(self, service: str) -> bool:
        until = self._opened_until.get(service, 0.0)
        if until <= 0.0:
            return True
        if time.time() >= until:
            # Half-open: allow one probe request
            self._opened_until.pop(service, None)
            self._failures[service] = max(0, self.failure_threshold - 1)
            return True
        return False

    def record_success(self, service: str) -> None:
        self._failures.pop(service, None)
        self._opened_until.pop(service, None)

    def record_failure(self, service: str) -> None:
        count = self._failures.get(service, 0) + 1
        self._failures[service] = count
        if count >= self.failure_threshold:
            self._opened_until[service] = time.time() + self.reset_seconds
            logger.warning("Circuit opened for %s for %ss after %s failures", service, self.reset_seconds, count)


circuit_breaker = CircuitBreaker()


def enqueue_job(
    background_tasks: BackgroundTasks | None,
    fn: Callable[..., Any],
    *args: Any,
    qstash_target_url: str | None = None,
    qstash_payload: dict[str, Any] | None = None,
) -> bool:
    """Dispatch heavy work to Upstash QStash when configured, else FastAPI BackgroundTasks."""
    settings = get_settings()
    if settings.qstash_enabled and qstash_target_url and circuit_breaker.allow_request("qstash"):
        try:
            resp = httpx.post(
                f"https://qstash.upstash.io/v2/publish/{qstash_target_url}",
                headers={
                    "Authorization": f"Bearer {settings.upstash_qstash_token}",
                    "Content-Type": "application/json",
                    "Upstash-Retries": "3",
                },
                json=qstash_payload or {},
                timeout=3.0,
            )
            if resp.status_code < 300:
                circuit_breaker.record_success("qstash")
                return True
            circuit_breaker.record_failure("qstash")
        except Exception as exc:
            circuit_breaker.record_failure("qstash")
            logger.warning("QStash enqueue fallback to local BackgroundTasks: %s", exc)

    if background_tasks is not None:
        background_tasks.add_task(fn, *args)
        return True
    return False
