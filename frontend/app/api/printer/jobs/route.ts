import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/shared/http/response";
import { listPrintJobsFromDb } from "@/modules/session/public";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const sessionId = req.nextUrl.searchParams.get("session_id") || undefined;
    const jobs = await listPrintJobsFromDb(sessionId);
    return jsonOk({ jobs });
  } catch (err) {
    return jsonError(err);
  }
}
