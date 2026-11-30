import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/shared/http/response";
import { syncCloudShareUrl } from "@/modules/session/public";

export async function POST(
  req: NextRequest,
  context: { params: { sessionId: string } }
) {
  try {
    const body = await req.json().catch(() => ({}));
    const origin = req.nextUrl.origin;
    const res = await syncCloudShareUrl(
      context.params.sessionId,
      body.public_base_url || origin
    );
    return jsonOk(res);
  } catch (err) {
    return jsonError(err);
  }
}
