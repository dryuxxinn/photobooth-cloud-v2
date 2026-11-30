import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/shared/http/response";
import { loginWithCredentials } from "@/modules/auth/public";
import { enforceRateLimit, getClientIp } from "@/shared/security/rateLimit";
import { recordAuditLog } from "@/shared/security/audit";

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    enforceRateLimit(`auth:login:${ip}`, 20, 60_000);
    const body = await req.json();
    const result = await loginWithCredentials(
      String(body.username || body.email || ""),
      String(body.password || "")
    );
    await recordAuditLog({
      actorId: result.user.id || result.user.username,
      actorRole: result.user.role,
      action: "AUTH_LOGIN_SUCCESS",
      ipAddress: ip,
      metadata: { provider: result.user.provider || "supabase" },
    });
    return jsonOk(result);
  } catch (err) {
    return jsonError(err);
  }
}
