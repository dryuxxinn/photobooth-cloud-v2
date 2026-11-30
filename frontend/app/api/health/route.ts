import { isSupabaseConfigured } from "@/shared/config/env";
import { jsonOk } from "@/shared/http/response";
import { getCurrentSessionState } from "@/modules/session/public";

export const dynamic = "force-dynamic";

export async function GET() {
  let sessionState = "IDLE";
  if (isSupabaseConfigured()) {
    try {
      const curr = await getCurrentSessionState();
      sessionState = curr.state;
    } catch {
      sessionState = "IDLE";
    }
  }

  return jsonOk({
    status: "healthy",
    version: "2.0.0-serverless",
    runtime: "vercel-serverless",
    supabase_configured: isSupabaseConfigured(),
    camera_driver: "adaptive",
    camera_connected: true,
    printer_driver: "adaptive",
    printer_ready: true,
    session_state: sessionState,
  });
}
