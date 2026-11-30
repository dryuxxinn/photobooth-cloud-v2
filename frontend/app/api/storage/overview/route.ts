import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/shared/http/response";
import { requireAdmin } from "@/modules/auth/public";
import { getStorageOverviewAndStats } from "@/modules/storage/public";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requireAdmin(req);
    const sp = req.nextUrl.searchParams;
    const data = await getStorageOverviewAndStats({
      device_id: sp.get("device_id") || undefined,
      session_id: sp.get("session_id") || undefined,
      photo_type: sp.get("photo_type") || undefined,
      date: sp.get("date") || undefined,
      job_status: sp.get("job_status") || undefined,
    });
    return jsonOk({ success: true, ...data });
  } catch (err) {
    return jsonError(err);
  }
}
