import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/shared/http/response";
import {
  getOperatorConfigFromDb,
  saveOperatorConfigToDb,
} from "@/modules/session/public";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const cfg = await getOperatorConfigFromDb();
    return jsonOk(cfg);
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const saved = await saveOperatorConfigToDb(body);
    return jsonOk(saved);
  } catch (err) {
    return jsonError(err);
  }
}
