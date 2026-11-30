import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/shared/http/response";
import { saveProcessedSessionMedia } from "@/modules/session/public";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const updated = await saveProcessedSessionMedia(body);
    return jsonOk(updated);
  } catch (err) {
    return jsonError(err);
  }
}
