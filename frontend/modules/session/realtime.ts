"use client";

import { getSupabaseBrowserClient } from "@/shared/supabase/client";
import { BoothOperatorConfig, SessionState } from "@/types/photobooth";

export interface RealtimeHandlers {
  onConnectionChange?: (connected: boolean) => void;
  onSessionStateChange?: (state: SessionState, sessionId: string) => void;
  onOperatorConfigUpdated?: (config: Partial<BoothOperatorConfig>) => void;
  onPaymentPaid?: (transactionId: string) => void;
}

/**
 * Subscribes to Supabase Realtime PostgreSQL changes for live Kiosk sync.
 * Replaces legacy WebSocket `/ws/session` in Vercel serverless architecture.
 */
export function subscribeBoothRealtime(handlers: RealtimeHandlers): () => void {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) {
    handlers.onConnectionChange?.(false);
    return () => {};
  }

  const channel = supabase
    .channel("photobooth-live-sync")
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "sessions" },
      (payload) => {
        const nextRow = payload.new as Record<string, unknown> | null;
        if (nextRow?.status && nextRow?.id) {
          handlers.onSessionStateChange?.(
            String(nextRow.status).toUpperCase() as SessionState,
            String(nextRow.id)
          );
        }
      }
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "booth_settings" },
      (payload) => {
        const nextRow = payload.new as Record<string, unknown> | null;
        if (
          nextRow?.key === "operator_config" &&
          nextRow?.value_json &&
          typeof nextRow.value_json === "object"
        ) {
          handlers.onOperatorConfigUpdated?.(
            nextRow.value_json as Partial<BoothOperatorConfig>
          );
        }
      }
    )
    .on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "payment_transactions" },
      (payload) => {
        const nextRow = payload.new as Record<string, unknown> | null;
        if (
          nextRow?.status === "PAID" &&
          typeof nextRow?.transaction_id === "string"
        ) {
          handlers.onPaymentPaid?.(nextRow.transaction_id);
        }
      }
    )
    .subscribe((status) => {
      handlers.onConnectionChange?.(status === "SUBSCRIBED");
    });

  return () => {
    supabase.removeChannel(channel);
  };
}
