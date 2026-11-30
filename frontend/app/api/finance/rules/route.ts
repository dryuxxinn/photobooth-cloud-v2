import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/shared/http/response";
import { requireAdmin } from "@/modules/auth/public";
import {
  listSettlementRulesFromDb,
  upsertSettlementRuleInDb,
} from "@/modules/finance/public";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requireAdmin(req);
    const rules = await listSettlementRulesFromDb();
    return jsonOk({ success: true, rules });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    await requireAdmin(req);
    const body = await req.json();
    const rule = await upsertSettlementRuleInDb(body);
    return jsonOk({
      success: true,
      rule,
      message: `Aturan '${rule.name}' berhasil disimpan.`,
    });
  } catch (err) {
    return jsonError(err);
  }
}
