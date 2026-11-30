import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/shared/http/response";
import { requireAdmin } from "@/modules/auth/public";
import { deleteSettlementRuleFromDb } from "@/modules/finance/public";

export async function DELETE(
  req: NextRequest,
  context: { params: { ruleId: string } }
) {
  try {
    await requireAdmin(req);
    const removed = await deleteSettlementRuleFromDb(context.params.ruleId);
    return jsonOk({
      success: true,
      removed,
      message: removed
        ? "Aturan potongan berhasil dihapus."
        : "Aturan potongan tidak ditemukan.",
    });
  } catch (err) {
    return jsonError(err);
  }
}
