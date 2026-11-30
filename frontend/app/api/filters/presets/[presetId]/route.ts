import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/shared/http/response";
import { requireAdmin } from "@/modules/auth/public";
import { deleteCustomFilterFromDb } from "@/modules/imaging/public";

export async function DELETE(
  req: NextRequest,
  context: { params: { presetId: string } }
) {
  try {
    await requireAdmin(req);
    const removed = await deleteCustomFilterFromDb(context.params.presetId);
    return jsonOk({
      success: true,
      removed,
      message: removed
        ? "Preset filter berhasil dihapus."
        : "Preset filter tidak ditemukan.",
    });
  } catch (err) {
    return jsonError(err);
  }
}
