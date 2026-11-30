import { jsonError, jsonOk } from "@/shared/http/response";
import { getCurrentSessionState } from "@/modules/session/public";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const res = await getCurrentSessionState();
    return jsonOk(res);
  } catch (err) {
    return jsonError(err);
  }
}
