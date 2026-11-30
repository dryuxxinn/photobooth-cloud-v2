import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/shared/http/response";
import { requireAdmin } from "@/modules/auth/public";
import { disconnectGoogleDrive } from "@/modules/storage/public";
import { recordAuditLog } from "@/shared/security/audit";
import { getClientIp } from "@/shared/security/rateLimit";

export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin(req);
    await disconnectGoogleDrive();
    await recordAuditLog({
      actorId: admin.id || admin.username,
      actorRole: admin.role,
      action: "GOOGLE_DRIVE_DISCONNECTED",
      ipAddress: getClientIp(req),
    });
    return jsonOk({
      success: true,
      message: "Koneksi Google Drive berhasil diputuskan.",
    });
  } catch (err) {
    return jsonError(err);
  }
}
