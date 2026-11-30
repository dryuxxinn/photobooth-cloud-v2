import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/shared/http/response";
import { requireAdmin } from "@/modules/auth/public";
import { calculateSettlement } from "@/modules/finance/public";

export async function POST(req: NextRequest) {
  try {
    await requireAdmin(req);
    const body = await req.json().catch(() => ({}));
    const data = await calculateSettlement({
      start_date: body.start_date,
      end_date: body.end_date,
      custom_rules: body.custom_rules,
    });
    return jsonOk({ success: true, data });
  } catch (err) {
    return jsonError(err);
  }
}
