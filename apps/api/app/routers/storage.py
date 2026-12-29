from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, File, Form, Request, UploadFile

from app.core.config import get_settings
from app.core.deps import AuthContext, get_auth_context
from app.core.exceptions import AppError
from app.core.responses import ok
from app.services.r2_storage import upload_bytes_to_r2

router = APIRouter(prefix="/api/v1/storage", tags=["Cloudflare R2 Storage"])

ALLOWED_MIME_TYPES = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "application/pdf": "pdf",
}
ALLOWED_FOLDERS = {"avatars", "homework", "materials", "gallery", "doubts"}
MAX_UPLOAD_BYTES = 5 * 1024 * 1024  # 5 MB


@router.get("/status")
def storage_status(request: Request, ctx: AuthContext = Depends(get_auth_context)):
    settings = get_settings()
    return ok({"r2_enabled": settings.r2_enabled, "bucket": settings.r2_bucket_name if settings.r2_enabled else None}, request)


@router.post("/upload", status_code=201)
async def upload_media(
    request: Request,
    folder: str = Form(default="avatars"),
    file: UploadFile = File(...),
    ctx: AuthContext = Depends(get_auth_context),
):
    settings = get_settings()
    if not settings.r2_enabled:
        raise AppError(503, "STORAGE_UNCONFIGURED", "Cloudflare R2 storage is not configured on the server yet.")

    clean_folder = folder.strip().lower()
    if clean_folder not in ALLOWED_FOLDERS:
        raise AppError(400, "INVALID_FOLDER", "Upload folder must be one of: avatars, homework, materials, gallery.")

    content_type = (file.content_type or "").lower()
    ext = ALLOWED_MIME_TYPES.get(content_type)
    if not ext:
        raise AppError(415, "UNSUPPORTED_MEDIA_TYPE", "Only JPEG, PNG, WebP images and PDF files are allowed.")

    raw = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(raw) > MAX_UPLOAD_BYTES:
        raise AppError(413, "FILE_TOO_LARGE", "File exceeds the 5 MB upload limit.")
    if not raw:
        raise AppError(400, "EMPTY_FILE", "Uploaded file is empty.")

    object_key = f"{clean_folder}/{ctx.user.id}/{uuid.uuid4().hex}.{ext}"
    try:
        public_url = upload_bytes_to_r2(object_key=object_key, data=raw, content_type=content_type)
    except Exception as exc:
        raise AppError(502, "STORAGE_UPLOAD_FAILED", "Could not upload file to Cloudflare R2.") from exc

    return ok({"url": public_url, "key": object_key, "content_type": content_type, "size_bytes": len(raw)}, request)
