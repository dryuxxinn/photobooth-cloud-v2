import { NextRequest } from "next/server";
import { HttpError, jsonError, jsonOk } from "@/shared/http/response";
import { findSessionById } from "@/modules/session/public";
import { completeResumableDriveUpload } from "@/modules/storage/public";
import { getSupabaseServerClient } from "@/shared/supabase/server";
import { enforceRateLimit, getClientIp } from "@/shared/security/rateLimit";

export async function POST(req: NextRequest) {
  try {
    enforceRateLimit(`upload:kiosk-complete:${getClientIp(req)}`, 100, 60_000);
    const body = await req.json();
    if (!body.session_id || !body.job_id || !body.drive_file_id) {
      throw new HttpError(
        400,
        "session_id, job_id, dan drive_file_id wajib disertakan."
      );
    }

    const sessionId = String(body.session_id);
    const session = await findSessionById(sessionId);
    if (!session) {
      throw new HttpError(404, "Sesi tidak ditemukan.");
    }

    const res = await completeResumableDriveUpload({
      job_id: String(body.job_id),
      drive_file_id: String(body.drive_file_id),
      session_id: sessionId,
      photo_type: body.photo_type ? String(body.photo_type) : undefined,
    });

    const updatedSession = await findSessionById(sessionId);
    if (
      updatedSession &&
      (!body.photo_type || body.photo_type === "original")
    ) {
      const nextStatus =
        updatedSession.photos_taken >= updatedSession.photos_required
          ? "PREVIEW"
          : "CAPTURING";
      await getSupabaseServerClient()
        .from("sessions")
        .update({ status: nextStatus })
        .eq("id", sessionId);
      updatedSession.status = nextStatus;
    }

    return jsonOk({ success: true, ...res, session: updatedSession });
  } catch (err) {
    return jsonError(err);
  }
}
