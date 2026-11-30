import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/shared/http/response";
import { requireAuthorizedDevice } from "@/modules/devices/public";
import { getSupabaseServerClient } from "@/shared/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const device = await requireAuthorizedDevice(req);
    const supabase = getSupabaseServerClient();
    const { data, error } = await supabase
      .from("upload_jobs")
      .select("id, photo_id, idempotency_key, retry_count, photos(session_id, filename, photo_type, mime_type)")
      .eq("device_id", device.id)
      .eq("upload_status", "pending")
      .order("created_at", { ascending: true })
      .limit(20);

    if (error) {
      throw new Error(`Gagal mengambil antrean retry device: ${error.message}`);
    }
    return jsonOk({
      success: true,
      device_code: device.device_code,
      retention_days: device.retention_days,
      pending_jobs: data || [],
    });
  } catch (err) {
    return jsonError(err);
  }
}
