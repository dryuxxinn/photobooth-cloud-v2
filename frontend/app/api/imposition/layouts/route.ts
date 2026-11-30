import { jsonOk } from "@/shared/http/response";
import { getImpositionLayoutsData } from "@/modules/templates/public";

export async function GET() {
  return jsonOk(getImpositionLayoutsData());
}
