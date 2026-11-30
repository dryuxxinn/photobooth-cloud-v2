import { NextRequest } from "next/server";
import { HttpError, jsonError, jsonOk } from "@/shared/http/response";
import { findSessionById } from "@/modules/session/public";
import {
  findDeviceByCode,
  listDevicesFromDb,
  registerBoothDevice,
} from "@/modules/devices/public";
import {
  initializeResumableDriveUpload,
  isGoogleDriveActive,
} from "@/modules/storage/public";
import { enforceRateLimit, getClientIp } from "@/shared/security/rateLimit";

async function resolveDefaultKioskDevice() {
  const existing = await findDeviceByCode("Device-001");
  if (existing) return existing;
  const all = await listDevicesFromDb();
  if (all.length > 0) return all[0];
  const created = await registerBoothDevice({
    device_code: "Device-001",
    name: "Kiosk Booth Utama",
    retention_days: 7,
  });
  return created.device;
}

/**
 * Browser-kiosk auto-switch endpoint:
 * - If Google Drive is NOT connected, returns { drive_active: false } so Kiosk uses Supabase Storage.
 * - If Google Drive IS connected, initializes a Resumable Upload URI for direct Browser -> Google Drive PUT.
 */
export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    enforceRateLimit(`upload:kiosk-init:${ip}`, 100, 60_000);

    const driveActive = await isGoogleDriveActive();
    if (!driveActive) {
      return jsonOk({ drive_active: false });
    }

    const body = await req.json();
    const sessionId = String(body.session_id || "");
    if (!sessionId) {
      throw new HttpError(400, "session_id wajib disertakan.");
    }

    const session = await findSessionById(sessionId);
    if (!session) {
      throw new HttpError(404, "Sesi photobooth tidak ditemukan.");
    }

    const device = await resolveDefaultKioskDevice();
    const res = await initializeResumableDriveUpload({
      device,
      session_id: sessionId,
      photo_id: body.photo_id ? String(body.photo_id) : undefined,
      filename: String(body.filename || `${sessionId}_${Date.now()}.jpg`),
      mime_type: String(body.mime_type || "image/jpeg"),
      file_size: Number(body.file_size || 0),
      photo_type: (body.photo_type || "original") as
        | "original"
        | "final"
        | "thumbnail"
        | "gif",
      photo_index: Number(body.photo_index || 1),
      idempotency_key: String(
        body.idempotency_key || `${sessionId}_${body.photo_type || "original"}_${Date.now()}`
      ),
      origin: req.headers.get("origin") || req.nextUrl.origin,
    });

    return jsonOk({
      drive_active: true,
      ...res,
    });
  } catch (err) {
    return jsonError(err);
  }
}
