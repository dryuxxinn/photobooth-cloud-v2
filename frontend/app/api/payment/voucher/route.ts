import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/shared/http/response";
import { verifyVoucher } from "@/modules/payment/public";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const res = await verifyVoucher(
      String(body.code || ""),
      Array.isArray(body.valid_codes) ? body.valid_codes : undefined
    );
    return jsonOk(res);
  } catch (err) {
    return jsonError(err);
  }
}
