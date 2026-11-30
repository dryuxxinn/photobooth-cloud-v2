import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/shared/http/response";
import { requireAdmin } from "@/modules/auth/public";
import {
  rotateDeviceApiKey,
  updateDeviceSettings,
} from "@/modules/devices/public";
import { recordAuditLog } from "@/shared/security/audit";
import { getClientIp } from "@/shared/security/rateLimit";

export async function PATCH(
  req: NextRequest,
  context: { params: { deviceId: string } }
) {
  try {
    const admin = await requireAdmin(req);
    const body = await req.json();

    if (body.rotate_key) {
      const rotated = await rotateDeviceApiKey(context.params.deviceId);
      await recordAuditLog({
        actorId: admin.id || admin.username,
        actorRole: admin.role,
        action: "DEVICE_KEY_ROTATED",
        targetType: "devices",
        targetId: context.params.deviceId,
        ipAddress: getClientIp(req),
      });
      return jsonOk({ success: true, ...rotated });
    }

    const updated = await updateDeviceSettings(context.params.deviceId, {
      name: typeof body.name === "string" ? body.name : undefined,
      is_active: typeof body.is_active === "boolean" ? body.is_active : undefined,
      retention_days:
        typeof body.retention_days === "number"
          ? body.retention_days
          : undefined,
    });

    return jsonOk({ success: true, device: updated });
  } catch (err) {
    return jsonError(err);
  }
}
