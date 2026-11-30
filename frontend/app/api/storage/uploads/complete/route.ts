import { NextRequest } from "next/server";
import { HttpError, jsonError, jsonOk } from "@/shared/http/response";
import { requireAuthorizedDevice } from "@/modules/devices/public";
import { completeResumableDriveUpload } from "@/modules/storage/public";

export async function POST(req: NextRequest) {
  try {
    const device = await requireAuthorizedDevice(req);
    const body = await req.json();

    if (!body.job_id || !body.drive_file_id) {
      throw new HttpError(400, "job_id dan drive_file_id wajib disertakan.");
    }

    const res = await completeResumableDriveUpload({
      job_id: String(body.job_id),
      drive_file_id: String(body.drive_file_id),
      device_id: device.id,
      session_id: body.session_id ? String(body.session_id) : undefined,
      photo_type: body.photo_type ? String(body.photo_type) : undefined,
    });

    return jsonOk({ success: true, ...res });
  } catch (err) {
    return jsonError(err);
  }
}
