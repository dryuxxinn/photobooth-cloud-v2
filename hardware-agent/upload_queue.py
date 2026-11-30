"""
Local Mini PC Persistent Upload Queue & Google Drive Resumable Uploader
========================================================================
- Persists jobs in local SQLite (`local_queue_data/upload_queue.db`) so uploads
  automatically resume after app restart or power loss.
- Calls Photobooth Cloud API `/api/storage/uploads/init` (with `X-Device-Key`)
  to obtain a Google Drive Resumable Session URI (never stores OAuth secrets).
- Streams file chunks directly to Google Drive (`PUT` with `Content-Range`).
- Retries failed/offline chunks with exponential backoff.
- NEVER deletes local files until `/api/storage/uploads/complete` confirms verification.
"""

import json
import logging
import os
import sqlite3
import threading
import time
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

import httpx

logger = logging.getLogger("hardware-agent.upload_queue")

CHUNK_SIZE = 2 * 1024 * 1024  # 2 MiB (multiple of 256 KiB required by Google Drive)


class LocalUploadQueue:
    def __init__(
        self,
        data_dir: Optional[Path] = None,
        cloud_api_url: Optional[str] = None,
        device_api_key: Optional[str] = None,
    ):
        self.data_dir = data_dir or Path(
            os.getenv("LOCAL_QUEUE_DIR", "hardware-agent/local_queue_data")
        )
        self.files_dir = self.data_dir / "files"
        self.files_dir.mkdir(parents=True, exist_ok=True)
        self.db_path = self.data_dir / "upload_queue.db"

        self.cloud_api_url = (
            cloud_api_url
            or os.getenv("CLOUD_API_BASE_URL", "http://localhost:3000/api")
        ).rstrip("/")
        self.device_api_key = (
            device_api_key or os.getenv("DEVICE_API_KEY", "")
        ).strip()

        self._lock = threading.Lock()
        self._stop_event = threading.Event()
        self._worker_thread: Optional[threading.Thread] = None
        self._init_db()

    def _get_conn(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), check_same_thread=False)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self) -> None:
        with self._get_conn() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS local_upload_jobs (
                    id TEXT PRIMARY KEY,
                    cloud_job_id TEXT,
                    session_id TEXT NOT NULL,
                    photo_id TEXT,
                    file_path TEXT NOT NULL,
                    filename TEXT NOT NULL,
                    mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
                    file_size INTEGER NOT NULL DEFAULT 0,
                    photo_type TEXT NOT NULL DEFAULT 'original',
                    photo_index INTEGER NOT NULL DEFAULT 1,
                    idempotency_key TEXT UNIQUE NOT NULL,
                    upload_url TEXT,
                    bytes_uploaded INTEGER NOT NULL DEFAULT 0,
                    status TEXT NOT NULL DEFAULT 'pending',
                    retry_count INTEGER NOT NULL DEFAULT 0,
                    next_retry_at REAL NOT NULL DEFAULT 0,
                    error_message TEXT,
                    drive_file_id TEXT,
                    verified INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    completed_at TEXT
                );
                """
            )

    def enqueue_file(
        self,
        session_id: str,
        file_path: Path,
        filename: str,
        mime_type: str = "image/jpeg",
        photo_type: str = "original",
        photo_index: int = 1,
        photo_id: Optional[str] = None,
        idempotency_key: Optional[str] = None,
    ) -> Dict[str, Any]:
        if not file_path.is_file():
            raise FileNotFoundError(f"File lokal tidak ditemukan: {file_path}")

        idem = idempotency_key or f"{session_id}_{photo_type}_{photo_index}_{filename}"
        file_size = file_path.stat().st_size
        now_iso = datetime.now(timezone.utc).isoformat()
        job_id = str(uuid.uuid4())

        with self._lock, self._get_conn() as conn:
            existing = conn.execute(
                "SELECT * FROM local_upload_jobs WHERE idempotency_key = ?", (idem,)
            ).fetchone()
            if existing:
                return dict(existing)

            conn.execute(
                """
                INSERT INTO local_upload_jobs (
                    id, session_id, photo_id, file_path, filename, mime_type,
                    file_size, photo_type, photo_index, idempotency_key,
                    status, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
                """,
                (
                    job_id,
                    session_id,
                    photo_id,
                    str(file_path),
                    filename,
                    mime_type,
                    file_size,
                    photo_type,
                    photo_index,
                    idem,
                    now_iso,
                ),
            )
            row = conn.execute(
                "SELECT * FROM local_upload_jobs WHERE id = ?", (job_id,)
            ).fetchone()
            return dict(row)

    def list_jobs(self, limit: int = 50) -> List[Dict[str, Any]]:
        with self._get_conn() as conn:
            rows = conn.execute(
                "SELECT * FROM local_upload_jobs ORDER BY created_at DESC LIMIT ?",
                (limit,),
            ).fetchall()
            return [dict(r) for r in rows]

    def _update_job(self, job_id: str, **fields: Any) -> None:
        if not fields:
            return
        cols = ", ".join(f"{k} = ?" for k in fields.keys())
        vals = list(fields.values()) + [job_id]
        with self._lock, self._get_conn() as conn:
            conn.execute(
                f"UPDATE local_upload_jobs SET {cols} WHERE id = ?",
                vals,
            )

    def _process_single_job(self, job: Dict[str, Any]) -> None:
        if not self.device_api_key:
            logger.warning("DEVICE_API_KEY belum diset; menunda upload queue.")
            return

        file_path = Path(job["file_path"])
        if not file_path.is_file():
            self._update_job(
                job["id"],
                status="failed",
                error_message="File lokal hilang sebelum diunggah.",
            )
            return

        file_size = file_path.stat().st_size
        headers = {"X-Device-Key": self.device_api_key}

        try:
            self._update_job(job["id"], status="uploading", error_message=None)

            # Step 1: Request or reuse Resumable Upload URI from Cloud Backend
            upload_url = job.get("upload_url")
            cloud_job_id = job.get("cloud_job_id")

            if not upload_url or not cloud_job_id:
                with httpx.Client(timeout=20.0) as client:
                    init_res = client.post(
                        f"{self.cloud_api_url}/storage/uploads/init",
                        headers=headers,
                        json={
                            "session_id": job["session_id"],
                            "photo_id": job.get("photo_id"),
                            "filename": job["filename"],
                            "mime_type": job["mime_type"],
                            "file_size": file_size,
                            "photo_type": job["photo_type"],
                            "photo_index": job["photo_index"],
                            "idempotency_key": job["idempotency_key"],
                        },
                    )
                if init_res.status_code >= 400:
                    raise RuntimeError(
                        f"Init upload gagal ({init_res.status_code}): {init_res.text}"
                    )
                init_data = init_res.json()
                cloud_job_id = init_data["job_id"]
                if init_data.get("already_completed"):
                    self._update_job(
                        job["id"],
                        cloud_job_id=cloud_job_id,
                        status="completed",
                        verified=1,
                        bytes_uploaded=file_size,
                        completed_at=datetime.now(timezone.utc).isoformat(),
                    )
                    return

                upload_url = init_data["upload_url"]
                self._update_job(
                    job["id"],
                    cloud_job_id=cloud_job_id,
                    upload_url=upload_url,
                )

            # Step 2: Stream chunks directly to Google Drive Resumable URI
            offset = int(job.get("bytes_uploaded") or 0)
            drive_file_id: Optional[str] = None

            with file_path.open("rb") as fh, httpx.Client(timeout=60.0) as client:
                fh.seek(offset)
                while offset < file_size:
                    chunk = fh.read(CHUNK_SIZE)
                    if not chunk:
                        break
                    end_byte = offset + len(chunk) - 1
                    put_res = client.put(
                        upload_url,
                        headers={
                            "Content-Length": str(len(chunk)),
                            "Content-Range": f"bytes {offset}-{end_byte}/{file_size}",
                            "Content-Type": job["mime_type"],
                        },
                        content=chunk,
                    )

                    if put_res.status_code in (200, 201):
                        body = put_res.json()
                        drive_file_id = body.get("id")
                        offset = file_size
                        self._update_job(job["id"], bytes_uploaded=offset)
                        break
                    elif put_res.status_code == 308:
                        range_hdr = put_res.headers.get("Range")
                        if range_hdr and "-" in range_hdr:
                            offset = int(range_hdr.split("-")[-1]) + 1
                        else:
                            offset = end_byte + 1
                        fh.seek(offset)
                        self._update_job(job["id"], bytes_uploaded=offset)
                    elif put_res.status_code in (404, 410):
                        # Resumable URI expired; clear it so next retry gets fresh URI
                        self._update_job(
                            job["id"], upload_url=None, bytes_uploaded=0
                        )
                        raise RuntimeError(
                            "Google Drive resumable session URI kedaluwarsa, akan diulang."
                        )
                    else:
                        raise RuntimeError(
                            f"Drive chunk PUT error ({put_res.status_code}): {put_res.text}"
                        )

            if not drive_file_id:
                raise RuntimeError("Google Drive tidak mengembalikan File ID.")

            # Step 3: Verify & finalize metadata with Cloud Backend
            with httpx.Client(timeout=20.0) as client:
                comp_res = client.post(
                    f"{self.cloud_api_url}/storage/uploads/complete",
                    headers=headers,
                    json={
                        "job_id": cloud_job_id,
                        "drive_file_id": drive_file_id,
                        "session_id": job["session_id"],
                        "photo_type": job["photo_type"],
                    },
                )
            if comp_res.status_code >= 400:
                raise RuntimeError(
                    f"Verifikasi upload gagal ({comp_res.status_code}): {comp_res.text}"
                )

            self._update_job(
                job["id"],
                status="completed",
                drive_file_id=drive_file_id,
                verified=1,
                bytes_uploaded=file_size,
                completed_at=datetime.now(timezone.utc).isoformat(),
                error_message=None,
            )

        except Exception as exc:
            retries = int(job.get("retry_count") or 0) + 1
            backoff_sec = min(300, 2**retries)
            err_msg = str(exc)
            self._update_job(
                job["id"],
                status="failed",
                retry_count=retries,
                next_retry_at=time.time() + backoff_sec,
                error_message=err_msg[:500],
            )
            if job.get("cloud_job_id"):
                try:
                    pct = (
                        round((int(job.get("bytes_uploaded") or 0) / max(1, file_size)) * 100)
                    )
                    with httpx.Client(timeout=10.0) as client:
                        client.post(
                            f"{self.cloud_api_url}/storage/uploads/fail",
                            headers=headers,
                            json={
                                "job_id": job["cloud_job_id"],
                                "error_message": err_msg[:500],
                                "upload_progress": pct,
                            },
                        )
                except Exception:
                    pass

    def cleanup_expired_local_files(self, retention_days: int = 7) -> int:
        """Delete local temp files ONLY when verified=1 & older than retention_days."""
        cutoff = datetime.now(timezone.utc) - timedelta(days=max(1, retention_days))
        removed = 0
        with self._get_conn() as conn:
            rows = conn.execute(
                "SELECT id, file_path, completed_at FROM local_upload_jobs WHERE status = 'completed' AND verified = 1"
            ).fetchall()
            for row in rows:
                comp = row["completed_at"]
                if not comp:
                    continue
                try:
                    comp_dt = datetime.fromisoformat(comp.replace("Z", "+00:00"))
                    if comp_dt < cutoff:
                        fp = Path(row["file_path"])
                        if fp.is_file():
                            fp.unlink()
                            removed += 1
                except Exception:
                    pass
        return removed

    def _worker_loop(self) -> None:
        while not self._stop_event.is_set():
            now_ts = time.time()
            with self._get_conn() as conn:
                rows = conn.execute(
                    """
                    SELECT * FROM local_upload_jobs
                    WHERE status IN ('pending', 'uploading', 'failed')
                      AND next_retry_at <= ?
                      AND retry_count < 12
                    ORDER BY created_at ASC
                    LIMIT 3
                    """,
                    (now_ts,),
                ).fetchall()

            for r in rows:
                if self._stop_event.is_set():
                    break
                self._process_single_job(dict(r))

            self._stop_event.wait(3.0)

    def start_worker(self) -> None:
        if self._worker_thread and self._worker_thread.is_alive():
            return
        self._stop_event.clear()
        self._worker_thread = threading.Thread(
            target=self._worker_loop, daemon=True, name="drive-upload-worker"
        )
        self._worker_thread.start()

    def stop_worker(self) -> None:
        self._stop_event.set()
