from __future__ import annotations

import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse

from app.core.config import get_settings
from app.core.database import Base, SessionLocal, engine
from app.core.exceptions import AppError
from app.core.responses import err
from app.routers import admin, admin_modules, auth, dashboard, fees, health, notifications, profile, public, staff_advanced, storage, student_features, student_parent, teacher
from app.seed import bootstrap_neon


@asynccontextmanager
async def lifespan(_app: FastAPI):
    from sqlalchemy import text

    Base.metadata.create_all(bind=engine)
    if engine.dialect.name == "postgresql":
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE student_doubts ADD COLUMN IF NOT EXISTS attachment_url VARCHAR(500)"))
            conn.execute(text("ALTER TABLE student_doubts ADD COLUMN IF NOT EXISTS answer_attachment_url VARCHAR(500)"))
            conn.execute(text("ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS follow_up_date DATE"))
            conn.execute(text("ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS lead_tag VARCHAR(20)"))
            conn.execute(text("ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS follow_up_notes TEXT"))
    db = SessionLocal()
    try:
        bootstrap_neon(db)
    finally:
        db.close()
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    if settings.sentry_dsn:
        try:
            import sentry_sdk

            sentry_sdk.init(
                dsn=settings.sentry_dsn,
                environment=settings.app_env,
                traces_sample_rate=0.2,
                send_default_pii=False,
            )
        except Exception:
            pass
    app = FastAPI(
        title="Ashwin Coaching Center — CoachingOS API",
        version="0.1.0",
        description="Canonical /api/v1 backend backed by Neon PostgreSQL 16 with Mobile OTP Auth & Razorpay-ready billing.",
        lifespan=lifespan,
    )

    app.add_middleware(GZipMiddleware, minimum_size=500)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def add_request_id_and_headers(request: Request, call_next):
        req_id = request.headers.get("X-Request-ID") or f"req_{uuid.uuid4().hex[:18]}"
        request.state.request_id = req_id
        response = await call_next(request)
        response.headers["X-Request-ID"] = req_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    @app.exception_handler(AppError)
    async def app_err_handler(request: Request, exc: AppError):
        return JSONResponse(status_code=exc.status_code, content=err(exc.code, exc.message, request, exc.details))

    @app.exception_handler(RequestValidationError)
    async def validation_err_handler(request: Request, exc: RequestValidationError):
        details = [
            {
                "field": ".".join(str(p) for p in e.get("loc", []) if p != "body"),
                "code": e.get("type", "invalid"),
                "message": e.get("msg", "Invalid value"),
            }
            for e in exc.errors()
        ]
        return JSONResponse(status_code=422, content=err("VALIDATION_ERROR", "Please check the input fields.", request, details))

    @app.exception_handler(HTTPException)
    async def http_err_handler(request: Request, exc: HTTPException):
        return JSONResponse(status_code=exc.status_code, content=err("HTTP_ERROR", str(exc.detail), request))

    @app.exception_handler(Exception)
    async def generic_err_handler(request: Request, _exc: Exception):
        try:
            import sentry_sdk

            sentry_sdk.capture_exception(_exc)
        except Exception:
            pass
        return JSONResponse(status_code=500, content=err("INTERNAL_SERVER_ERROR", "An unexpected server error occurred.", request))

    app.include_router(health.router)
    app.include_router(public.router)
    app.include_router(auth.router)
    app.include_router(profile.router)
    app.include_router(notifications.router)
    app.include_router(dashboard.router)
    app.include_router(admin.router)
    app.include_router(admin_modules.router)
    app.include_router(teacher.router)
    app.include_router(student_parent.router)
    app.include_router(fees.router)
    app.include_router(student_features.router)
    app.include_router(staff_advanced.router)
    app.include_router(storage.router)
    return app


app = create_app()
