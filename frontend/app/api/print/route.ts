import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/shared/http/response";
import { recordPrintAndCompleteSession } from "@/modules/session/public";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const res = await recordPrintAndCompleteSession(
      String(body.session_id || ""),
      Number(body.copies || 1),
      String(body.printer_name || "Adaptive Print")
    );
    return jsonOk(res);
  } catch (err) {
    return jsonError(err);
  }
}
