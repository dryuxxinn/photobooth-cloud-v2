import crypto from "crypto";
import { NextRequest } from "next/server";
import { HttpError, jsonError, jsonOk } from "@/shared/http/response";
import { getCurrentUserOptional } from "@/modules/auth/public";
import { findSessionById } from "@/modules/session/public";
import { enforceRateLimit, getClientIp } from "@/shared/security/rateLimit";

export const dynamic = "force-dynamic";

function verifyTokenMatch(expected?: string | null, provided?: string | null): boolean {
  if (!expected || !provided) return false;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(provided, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Private Customer Gallery Metadata Endpoint:
 * Requires valid `gallery_access_token` (?t=...) OR authenticated admin/operator.
 */
export async function GET(
  req: NextRequest,
  context: { params: { sessionId: string } }
) {
  try {
    enforceRateLimit(`gallery:meta:${getClientIp(req)}`, 120, 60_000);
    const session = await findSessionById(context.params.sessionId);
    if (!session) {
      throw new HttpError(404, "Galeri sesi tidak ditemukan.");
    }

    const providedToken = req.nextUrl.searchParams.get("t");
    const operator = await getCurrentUserOptional(req);

    // If session has a gallery_access_token, enforce it unless caller is logged-in operator
    if (
      session.gallery_access_token &&
      !operator &&
      !verifyTokenMatch(session.gallery_access_token, providedToken)
    ) {
      throw new HttpError(
        403,
        "Akses galeri ditolak: Token galeri tidak valid atau hilang. Pindai ulang QR Code resmi dari bilik foto."
      );
    }

    return jsonOk({
      session_id: session.session_id,
      customer_name: session.customer_name,
      status: session.status,
      template_id: session.template_id,
      filter_name: session.filter_name,
      frame_color: session.frame_color,
      processed_image_url: session.processed_image_url,
      gif_url: session.gif_url,
      photos: session.photos,
      started_at: session.started_at,
      completed_at: session.completed_at,
    });
  } catch (err) {
    return jsonError(err);
  }
}
