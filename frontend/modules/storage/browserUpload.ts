"use client";

/**
 * Browser-side Direct Resumable Upload helper (for when Google Drive is connected
 * and Kiosk runs directly in browser without Local Mini PC Queue, or auto-switches).
 * Binary data goes directly from Browser -> Google Drive Resumable URI (never via Vercel).
 */

export function dataUrlToBlob(dataUrl: string): Blob {
  const [header, b64] = dataUrl.split(",");
  const mimeMatch = /data:([^;]+);base64/.exec(header || "");
  const mime = mimeMatch ? mimeMatch[1] : "image/jpeg";
  const binStr = atob(b64 || "");
  const len = binStr.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export async function tryDirectGoogleDriveUpload(params: {
  sessionId: string;
  filename: string;
  dataUrl: string;
  photoType: "original" | "final" | "thumbnail" | "gif";
  photoIndex?: number;
  photoId?: string;
}): Promise<
  | { uploadedToDrive: false }
  | { uploadedToDrive: true; driveFileId: string; jobId: string; photoId: string }
> {
  const blob = dataUrlToBlob(params.dataUrl);
  const idempotencyKey = `${params.sessionId}_${params.photoType}_${params.photoIndex ?? 1}_${params.filename}`;

  const initRes = await fetch("/api/storage/uploads/kiosk-init", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      session_id: params.sessionId,
      photo_id: params.photoId,
      filename: params.filename,
      mime_type: blob.type || "image/jpeg",
      file_size: blob.size,
      photo_type: params.photoType,
      photo_index: params.photoIndex ?? 1,
      idempotency_key: idempotencyKey,
    }),
  });

  if (!initRes.ok) {
    return { uploadedToDrive: false };
  }

  const initData = await initRes.json();
  if (!initData.drive_active || !initData.upload_url) {
    return { uploadedToDrive: false };
  }

  // PUT directly to Google Drive Resumable URI (zero Vercel binary bandwidth)
  const drivePut = await fetch(initData.upload_url, {
    method: "PUT",
    headers: {
      "Content-Type": blob.type || "image/jpeg",
    },
    body: blob,
  });

  if (!drivePut.ok) {
    throw new Error(`Upload langsung ke Google Drive gagal (${drivePut.status}).`);
  }

  const driveJson = (await drivePut.json()) as { id?: string };
  if (!driveJson.id) {
    throw new Error("Google Drive tidak mengembalikan File ID.");
  }

  const compRes = await fetch("/api/storage/uploads/kiosk-complete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      session_id: params.sessionId,
      job_id: initData.job_id,
      drive_file_id: driveJson.id,
      photo_type: params.photoType,
    }),
  });

  if (!compRes.ok) {
    throw new Error("Gagal memverifikasi upload Google Drive.");
  }

  return {
    uploadedToDrive: true,
    driveFileId: driveJson.id,
    jobId: initData.job_id,
    photoId: initData.photo_id,
  };
}
