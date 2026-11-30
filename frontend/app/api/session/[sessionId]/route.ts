import { NextRequest } from "next/server";
import { HttpError, jsonError, jsonOk } from "@/shared/http/response";
import { findSessionById } from "@/modules/session/public";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: { sessionId: string } }
) {
  try {
    const session = await findSessionById(context.params.sessionId);
    if (!session) {
      throw new HttpError(404, "Sesi foto tidak ditemukan.");
    }
    return jsonOk(session);
  } catch (err) {
    return jsonError(err);
  }
}
