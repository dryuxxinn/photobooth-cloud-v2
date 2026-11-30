import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/shared/http/response";
import { requireAdmin } from "@/modules/auth/public";
import {
  listDevicesFromDb,
  registerBoothDevice,
} from "@/modules/devices/public";
import { recordAuditLog } from "@/shared/security/audit";
import { getClientIp } from "@/shared/security/rateLimit";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requireAdmin(req);
    const devices = await listDevicesFromDb();
    return jsonOk({ success: true, devices });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin(req);
    const body = await req.json();
    const res = await registerBoothDevice({
      device_code: String(body.device_code || ""),
      name: String(body.name || ""),
      retention_days: body.retention_days ? Number(body.retention_days) : 7,
    });
    await recordAuditLog({
      actorId: admin.id || admin.username,
      actorRole: admin.role,
      action: "DEVICE_REGISTERED",
      targetType: "devices",
      targetId: res.device.id,
      ipAddress: getClientIp(req),
      metadata: { device_code: res.device.device_code },
    });
    return jsonOk({ success: true, ...res }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
