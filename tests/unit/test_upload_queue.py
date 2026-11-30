import importlib.util
import sys
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest

QUEUE_PATH = Path(__file__).resolve().parents[2] / "hardware-agent" / "upload_queue.py"
spec = importlib.util.spec_from_file_location("upload_queue", QUEUE_PATH)
upload_queue_mod = importlib.util.module_from_spec(spec)
assert spec and spec.loader
spec.loader.exec_module(upload_queue_mod)
LocalUploadQueue = upload_queue_mod.LocalUploadQueue


def test_enqueue_prevents_duplicate_idempotency_key(tmp_path):
    q = LocalUploadQueue(
        data_dir=tmp_path,
        cloud_api_url="https://example.vercel.app/api",
        device_api_key="dryu_dev_test123",
    )
    sample = tmp_path / "pose1.jpg"
    sample.write_bytes(b"JPEG_BYTES_12345")

    j1 = q.enqueue_file(
        session_id="sess_01",
        file_path=sample,
        filename="pose1.jpg",
        photo_type="original",
        photo_index=1,
        idempotency_key="idem_unique_1",
    )
    j2 = q.enqueue_file(
        session_id="sess_01",
        file_path=sample,
        filename="pose1.jpg",
        photo_type="original",
        photo_index=1,
        idempotency_key="idem_unique_1",
    )
    assert j1["id"] == j2["id"]
    assert len(q.list_jobs()) == 1


def test_resumable_upload_success_and_retention_cleanup(tmp_path):
    q = LocalUploadQueue(
        data_dir=tmp_path,
        cloud_api_url="https://example.vercel.app/api",
        device_api_key="dryu_dev_test123",
    )
    sample = tmp_path / "strip_final.jpg"
    sample.write_bytes(b"A" * 1024)

    job = q.enqueue_file(
        session_id="sess_02",
        file_path=sample,
        filename="strip_final.jpg",
        photo_type="final",
        photo_index=99,
    )

    mock_init = MagicMock(
        status_code=200,
        json=lambda: {
            "job_id": "cloud_job_1",
            "upload_url": "https://www.googleapis.com/upload/drive/v3/files?upload_id=abc",
            "already_completed": False,
        },
    )
    mock_put = MagicMock(
        status_code=200,
        json=lambda: {"id": "gdrive_file_999"},
    )
    mock_complete = MagicMock(
        status_code=200,
        json=lambda: {"verified": True, "storage_file_id": "gdrive_file_999"},
    )

    mock_client = MagicMock()
    mock_client.__enter__.return_value = mock_client
    mock_client.post.side_effect = [mock_init, mock_complete]
    mock_client.put.return_value = mock_put

    with patch.object(upload_queue_mod.httpx, "Client", return_value=mock_client):
        q._process_single_job(job)

    jobs = q.list_jobs()
    assert jobs[0]["status"] == "completed"
    assert jobs[0]["verified"] == 1
    assert jobs[0]["drive_file_id"] == "gdrive_file_999"
    # Local file must NOT be deleted immediately after upload
    assert sample.is_file()

    # Backdate completed_at beyond retention policy and verify cleanup removes only verified files
    q._update_job(job["id"], completed_at="2020-01-01T00:00:00+00:00")
    removed = q.cleanup_expired_local_files(retention_days=7)
    assert removed == 1
    assert not sample.is_file()


def test_offline_failure_retains_local_file_and_sets_exponential_backoff(tmp_path):
    q = LocalUploadQueue(
        data_dir=tmp_path,
        cloud_api_url="https://example.vercel.app/api",
        device_api_key="dryu_dev_test123",
    )
    sample = tmp_path / "offline_pose.jpg"
    sample.write_bytes(b"RAW_BYTES")

    job = q.enqueue_file(
        session_id="sess_03",
        file_path=sample,
        filename="offline_pose.jpg",
    )

    mock_client = MagicMock()
    mock_client.__enter__.return_value = mock_client
    mock_client.post.side_effect = ConnectionError("Internet disconnected")

    with patch.object(upload_queue_mod.httpx, "Client", return_value=mock_client):
        q._process_single_job(job)

    updated = q.list_jobs()[0]
    assert updated["status"] == "failed"
    assert updated["retry_count"] == 1
    assert updated["verified"] == 0
    assert updated["next_retry_at"] > 0
    # Crucial: local file MUST remain intact on failure
    assert sample.is_file()
