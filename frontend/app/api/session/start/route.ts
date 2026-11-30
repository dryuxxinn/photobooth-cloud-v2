import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/shared/http/response";
import { startNewSession } from "@/modules/session/public";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const session = await startNewSession(body);
    return jsonOk(session, 201);
  } catch (err) {
    return jsonError(err);
  }
}
