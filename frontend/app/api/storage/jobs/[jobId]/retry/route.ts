import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/shared/http/response";
import { requireAdmin } from "@/modules/auth/public";
import { markJobPendingRetry } from "@/modules/storage/public";
import { recordAuditLog } from "@/shared/security/audit";
import { getClientIp } from "@/shared/security/rateLimit";

export async function POST(
  req: NextRequest,
  context: { params: { jobId: string } }
) {
  try {
    const admin = await requireAdmin(req);
    await markJobPendingRetry(context.params.jobId);
    await recordAuditLog({
      actorId: admin.id || admin.username,
      actorRole: admin.role,
      action: "UPLOAD_JOB_MANUAL_RETRY",
      targetType: "upload_jobs",
      targetId: context.params.jobId,
      ipAddress: getClientIp(req),
    });
    return jsonOk({
      success: true,
      message: "Job upload dijadwalkan untuk dicoba ulang.",
    });
  } catch (err) {
    return jsonError(err);
  }
}
