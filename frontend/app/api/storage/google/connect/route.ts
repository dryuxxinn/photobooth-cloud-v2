import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/shared/http/response";
import { requireAdmin } from "@/modules/auth/public";
import { startGoogleOAuthFlow } from "@/modules/storage/public";
import { enforceRateLimit, getClientIp } from "@/shared/security/rateLimit";
import { recordAuditLog } from "@/shared/security/audit";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    enforceRateLimit(`oauth:connect:${ip}`, 15, 60_000);
    const admin = await requireAdmin(req);
    const { authUrl } = startGoogleOAuthFlow(
      admin.id || admin.username,
      req.nextUrl.origin
    );
    await recordAuditLog({
      actorId: admin.id || admin.username,
      actorRole: admin.role,
      action: "GOOGLE_DRIVE_OAUTH_INIT",
      ipAddress: ip,
    });
    return jsonOk({ success: true, auth_url: authUrl });
  } catch (err) {
    return jsonError(err);
  }
}
