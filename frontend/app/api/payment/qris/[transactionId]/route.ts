import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/shared/http/response";
import { getQrisTransactionStatus } from "@/modules/payment/public";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: { transactionId: string } }
) {
  try {
    const tx = await getQrisTransactionStatus(context.params.transactionId);
    return jsonOk(tx);
  } catch (err) {
    return jsonError(err);
  }
}
