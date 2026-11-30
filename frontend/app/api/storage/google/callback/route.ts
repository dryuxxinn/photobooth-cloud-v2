import { NextRequest, NextResponse } from "next/server";
import { handleGoogleOAuthCallback } from "@/modules/storage/public";
import { recordAuditLog } from "@/shared/security/audit";
import { getClientIp } from "@/shared/security/rateLimit";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const oauthError = req.nextUrl.searchParams.get("error");

  if (oauthError) {
    return NextResponse.redirect(
      `${origin}/admin?tab=storage&drive_error=${encodeURIComponent(oauthError)}`
    );
  }

  if (!code || !state) {
    return NextResponse.redirect(
      `${origin}/admin?tab=storage&drive_error=${encodeURIComponent("Kode otorisasi Google tidak ditemukan.")}`
    );
  }

  try {
    const result = await handleGoogleOAuthCallback({
      code,
      state,
      requestOrigin: origin,
    });
    await recordAuditLog({
      actorId: result.actor,
      actorRole: "admin",
      action: "GOOGLE_DRIVE_CONNECTED",
      targetType: "storage_integrations",
      targetId: result.accountEmail,
      ipAddress: getClientIp(req),
    });
    return NextResponse.redirect(
      `${origin}/admin?tab=storage&drive=connected&email=${encodeURIComponent(result.accountEmail)}`
    );
  } catch (err: any) {
    const msg = err?.message || "Gagal menghubungkan Google Drive.";
    return NextResponse.redirect(
      `${origin}/admin?tab=storage&drive_error=${encodeURIComponent(msg)}`
    );
  }
}
