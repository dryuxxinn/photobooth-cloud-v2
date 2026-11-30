import { NextRequest } from "next/server";
import { HttpError, jsonError, jsonOk } from "@/shared/http/response";
import { requireAuthorizedDevice } from "@/modules/devices/public";
import { reportUploadFailure } from "@/modules/storage/public";

export async function POST(req: NextRequest) {
  try {
    await requireAuthorizedDevice(req);
    const body = await req.json();
    if (!body.job_id) {
      throw new HttpError(400, "job_id wajib disertakan.");
    }
    await reportUploadFailure({
      job_id: String(body.job_id),
      error_message: String(body.error_message || "Upload failed"),
      upload_progress:
        typeof body.upload_progress === "number"
          ? body.upload_progress
          : undefined,
    });
    return jsonOk({ success: true });
  } catch (err) {
    return jsonError(err);
  }
}
