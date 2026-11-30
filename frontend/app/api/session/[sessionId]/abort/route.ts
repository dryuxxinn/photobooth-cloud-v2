import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/shared/http/response";
import { abortSessionById } from "@/modules/session/public";

export async function POST(
  _req: NextRequest,
  context: { params: { sessionId: string } }
) {
  try {
    const res = await abortSessionById(context.params.sessionId);
    return jsonOk(res);
  } catch (err) {
    return jsonError(err);
  }
}
