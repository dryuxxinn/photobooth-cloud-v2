"""
Dryu Photobooth — Local Mini PC Hardware & Upload Queue Agent (Port 8001)
=========================================================================
1. Camera & Printer bridge for DSLR USB (gPhoto2), Sony Wi-Fi Direct, and CUPS.
2. Persistent Local Upload Queue (`upload_queue.py`) for reliable chunked
   Google Drive Resumable Uploads with retry & exponential backoff.
"""

import base64
import importlib.util
import os
import sys
import tempfile
import urllib.request
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

_AGENT_DIR = str(Path(__file__).resolve().parent)
if _AGENT_DIR not in sys.path:
    sys.path.insert(0, _AGENT_DIR)

from drivers.camera import (
    configure_camera_service,
    get_camera_service,
)
from drivers.printer import get_printer_service

# Load upload_queue.py relative to this file so uvicorn works cleanly from repo root
_queue_spec = importlib.util.spec_from_file_location(
    "hardware_agent_upload_queue",
    Path(__file__).with_name("upload_queue.py"),
)
_queue_mod = importlib.util.module_from_spec(_queue_spec)
assert _queue_spec and _queue_spec.loader
_queue_spec.loader.exec_module(_queue_mod)
LocalUploadQueue = _queue_mod.LocalUploadQueue

upload_queue = LocalUploadQueue()

app = FastAPI(
    title="Dryu Photobooth Local Hardware & Upload Agent",
    version="2.1.0",
    description="Local Mini PC bridge for DSLR/Wi-Fi camera, CUPS printer, and reliable Google Drive upload queue.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def on_startup():
    upload_queue.start_worker()


@app.on_event("shutdown")
def on_shutdown():
    upload_queue.stop_worker()


class CameraConfigPayload(BaseModel):
    driver: str = "wifi"
    model: Optional[str] = None
    wifi_ip: Optional[str] = None
    wifi_port: Optional[int] = None
    wifi_protocol: Optional[str] = None


class PrintUrlPayload(BaseModel):
    image_url: str
    copies: int = 1


class EnqueueUploadPayload(BaseModel):
    session_id: str
    filename: str
    image_data: str
    mime_type: str = "image/jpeg"
    photo_type: str = "original"
    photo_index: int = 1
    photo_id: Optional[str] = None
    idempotency_key: Optional[str] = None


@app.get("/health")
def health():
    cam = get_camera_service()
    prn = get_printer_service()
    return {
        "status": "healthy",
        "mode": "local_hardware_agent",
        "camera_connected": cam.is_connected(),
        "printer_ready": prn.is_ready(),
        "upload_queue_configured": bool(upload_queue.device_api_key),
    }


@app.get("/camera/status")
def camera_status():
    return get_camera_service().get_status()


@app.post("/camera/config")
def camera_config(payload: CameraConfigPayload):
    cam = configure_camera_service(
        driver=payload.driver,
        model=payload.model,
        wifi_ip=payload.wifi_ip,
        wifi_port=payload.wifi_port,
        wifi_protocol=payload.wifi_protocol,
    )
    return cam.get_status()


@app.post("/camera/capture-data")
def camera_capture_data():
    """Capture from physical DSLR/Wi-Fi camera and return JPEG as base64 Data URL."""
    cam = get_camera_service()
    with tempfile.TemporaryDirectory() as tmpdir:
        out_path = Path(tmpdir) / "capture.jpg"
        saved = cam.capture(out_path)
        if not saved or not Path(saved).is_file():
            raise HTTPException(
                status_code=500, detail="Kamera gagal menyimpan hasil tangkapan."
            )
        raw_bytes = Path(saved).read_bytes()
        b64 = base64.b64encode(raw_bytes).decode("ascii")
        return {
            "success": True,
            "filename": Path(saved).name,
            "image_data": f"data:image/jpeg;base64,{b64}",
        }


@app.post("/uploads/enqueue")
def enqueue_local_upload(payload: EnqueueUploadPayload):
    """Persist file locally on Mini PC and enqueue reliable resumable upload to Google Drive."""
    raw = payload.image_data.strip()
    if "," in raw and raw.startswith("data:"):
        raw = raw.split(",", 1)[1]
    file_bytes = base64.b64decode(raw)

    session_dir = upload_queue.files_dir / payload.session_id
    session_dir.mkdir(parents=True, exist_ok=True)
    local_path = session_dir / payload.filename
    local_path.write_bytes(file_bytes)

    job = upload_queue.enqueue_file(
        session_id=payload.session_id,
        file_path=local_path,
        filename=payload.filename,
        mime_type=payload.mime_type,
        photo_type=payload.photo_type,
        photo_index=payload.photo_index,
        photo_id=payload.photo_id,
        idempotency_key=payload.idempotency_key,
    )
    return {"success": True, "job": job}


@app.get("/uploads/queue")
def list_local_queue():
    return {"success": True, "jobs": upload_queue.list_jobs()}


@app.post("/uploads/cleanup")
def cleanup_local_files(retention_days: int = 7):
    removed = upload_queue.cleanup_expired_local_files(retention_days)
    return {"success": True, "removed_files": removed}


@app.get("/printer/status")
def printer_status():
    return get_printer_service().get_status()


@app.post("/printer/print-url")
def printer_print_url(payload: PrintUrlPayload):
    """Download strip image from URL and send to local CUPS printer."""
    prn = get_printer_service()
    try:
        with tempfile.TemporaryDirectory() as tmpdir:
            local_file = Path(tmpdir) / "print_strip.jpg"
            urllib.request.urlretrieve(payload.image_url, str(local_file))
            result = prn.print_image(local_file, copies=max(1, payload.copies))
            return {
                "success": bool(result.get("success", True)),
                "message": result.get("message", "Cetak dikirim ke printer lokal."),
            }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Gagal mencetak: {exc}")
