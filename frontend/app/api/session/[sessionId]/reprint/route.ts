import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/shared/http/response";
import { recordPrintAndCompleteSession } from "@/modules/session/public";

export async function POST(
  req: NextRequest,
  context: { params: { sessionId: string } }
) {
  try {
    const body = await req.json().catch(() => ({}));
    const copies = Number(body.copies || 1);
    const res = await recordPrintAndCompleteSession(
      context.params.sessionId,
      copies
    );
    return jsonOk({
      success: true,
      message: res.message,
      job_id: res.print_job.id,
      session_id: context.params.sessionId,
    });
  } catch (err) {
    return jsonError(err);
  }
}
