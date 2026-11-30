import { jsonOk } from "@/shared/http/response";
import { AR_PRESETS_CATALOG } from "@/modules/ar/public";

export async function GET() {
  return jsonOk(AR_PRESETS_CATALOG);
}
