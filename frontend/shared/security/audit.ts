import { getSupabaseServerClient } from "@/shared/supabase/server";
import { isSupabaseConfigured } from "@/shared/config/env";

export async function recordAuditLog(params: {
  actorId?: string | null;
  actorRole?: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
  ipAddress?: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  if (!isSupabaseConfigured()) return;
  try {
    const supabase = getSupabaseServerClient();
    await supabase.from("audit_logs").insert({
      actor_id: params.actorId || null,
      actor_role: params.actorRole || null,
      action: params.action,
      target_type: params.targetType || null,
      target_id: params.targetId || null,
      ip_address: params.ipAddress || null,
      metadata: params.metadata || {},
    });
  } catch {
    // Non-blocking audit logging
  }
}
