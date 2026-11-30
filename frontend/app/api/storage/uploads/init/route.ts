import { NextRequest } from "next/server";
import { HttpError, jsonError, jsonOk } from "@/shared/http/response";
import { requireAuthorizedDevice } from "@/modules/devices/public";
import { initializeResumableDriveUpload } from "@/modules/storage/public";
import { enforceRateLimit, getClientIp } from "@/shared/security/rateLimit";

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    enforceRateLimit(`upload:init:${ip}`, 120, 60_000);

    const device = await requireAuthorizedDevice(req);
    const body = await req.json();

    if (!body.session_id || !body.filename || !body.idempotency_key) {
      throw new HttpError(
        400,
        "session_id, filename, dan idempotency_key wajib disertakan."
      );
    }

    const res = await initializeResumableDriveUpload({
      device,
      session_id: String(body.session_id),
      photo_id: body.photo_id ? String(body.photo_id) : undefined,
      filename: String(body.filename),
      mime_type: String(body.mime_type || "image/jpeg"),
      file_size: Number(body.file_size || 0),
      photo_type: (body.photo_type || "original") as
        | "original"
        | "final"
        | "thumbnail"
        | "gif",
      photo_index: body.photo_index ? Number(body.photo_index) : 1,
      idempotency_key: String(body.idempotency_key),
    });

    return jsonOk({ success: true, ...res });
  } catch (err) {
    return jsonError(err);
  }
}
