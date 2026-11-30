import { jsonError, jsonOk } from "@/shared/http/response";
import { resetSystemSessions } from "@/modules/session/public";

export async function POST() {
  try {
    const res = await resetSystemSessions();
    return jsonOk(res);
  } catch (err) {
    return jsonError(err);
  }
}
