import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/shared/http/response";
import { confirmQrisTransaction } from "@/modules/payment/public";

export async function POST(
  _req: NextRequest,
  context: { params: { transactionId: string } }
) {
  try {
    const tx = await confirmQrisTransaction(context.params.transactionId);
    return jsonOk(tx);
  } catch (err) {
    return jsonError(err);
  }
}
