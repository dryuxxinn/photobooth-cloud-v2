import { jsonError, jsonOk } from "@/shared/http/response";
import { listTemplatesWithOverlays } from "@/modules/templates/public";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await listTemplatesWithOverlays();
    return jsonOk(data);
  } catch (err) {
    return jsonError(err);
  }
}
