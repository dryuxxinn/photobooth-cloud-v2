import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/shared/http/response";
import { createQrisTransaction } from "@/modules/payment/public";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const tx = await createQrisTransaction(
      Number(body.amount || 35000),
      String(body.package_name || "Sweet Studio Photo Session")
    );
    return jsonOk(tx, 201);
  } catch (err) {
    return jsonError(err);
  }
}
