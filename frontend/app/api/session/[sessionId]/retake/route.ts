import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/shared/http/response";
import { retakeSessionLastPhoto } from "@/modules/session/public";

export async function POST(
  _req: NextRequest,
  context: { params: { sessionId: string } }
) {
  try {
    const updated = await retakeSessionLastPhoto(context.params.sessionId);
    return jsonOk(updated);
  } catch (err) {
    return jsonError(err);
  }
}
