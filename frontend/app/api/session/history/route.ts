import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/shared/http/response";
import { listRecentSessions } from "@/modules/session/public";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const limitParam = Number(req.nextUrl.searchParams.get("limit") || "25");
    const limit = Number.isFinite(limitParam) ? Math.min(200, Math.max(1, limitParam)) : 25;
    const sessions = await listRecentSessions(limit);
    return jsonOk({ sessions });
  } catch (err) {
    return jsonError(err);
  }
}
