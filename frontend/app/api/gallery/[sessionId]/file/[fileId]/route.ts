import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { HttpError, jsonError } from "@/shared/http/response";
import { getCurrentUserOptional } from "@/modules/auth/public";
import { getSupabaseServerClient } from "@/shared/supabase/server";
import { streamPrivateDriveFile } from "@/modules/storage/public";
import { enforceRateLimit, getClientIp } from "@/shared/security/rateLimit";

export const dynamic = "force-dynamic";

function verifyTokenMatch(expected?: string | null, provided?: string | null): boolean {
  if (!expected || !provided) return false;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(provided, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Private Photo Delivery Proxy from Google Drive:
 * - Verifies session gallery token (or logged-in operator)
 * - Verifies fileId actually belongs to the requested session (prevents IDOR)
 * - Streams private file directly from Google Drive API with caching headers
 */
export async function GET(
  req: NextRequest,
  context: { params: { sessionId: string; fileId: string } }
) {
  try {
    enforceRateLimit(`gallery:file:${getClientIp(req)}`, 240, 60_000);

    const { sessionId, fileId } = context.params;
    const providedToken = req.nextUrl.searchParams.get("t");
    const isDownload = req.nextUrl.searchParams.get("download") === "1";

    const supabase = getSupabaseServerClient();
    const { data: sessionRow } = await supabase
      .from("sessions")
      .select("id, gallery_access_token")
      .eq("id", sessionId)
      .maybeSingle();

    if (!sessionRow) {
      throw new HttpError(404, "Sesi tidak ditemukan.");
    }

    const operator = await getCurrentUserOptional(req);
    if (
      sessionRow.gallery_access_token &&
      !operator &&
      !verifyTokenMatch(sessionRow.gallery_access_token, providedToken)
    ) {
      throw new HttpError(403, "Token akses galeri tidak valid.");
    }

    // Verify ownership: the Google Drive fileId must belong to this session
    const { data: photoRow } = await supabase
      .from("photos")
      .select("filename, original_filename, mime_type, storage_file_id")
      .eq("session_id", sessionId)
      .eq("storage_file_id", fileId)
      .maybeSingle();

    if (!photoRow) {
      throw new HttpError(
        404,
        "File tidak terdaftar pada sesi photobooth ini."
      );
    }

    const driveRes = await streamPrivateDriveFile(
      fileId,
      req.headers.get("range")
    );
    if (!driveRes.ok || !driveRes.body) {
      throw new HttpError(
        driveRes.status || 502,
        "Gagal mengambil media dari Google Drive."
      );
    }

    const filename = (
      photoRow.original_filename ||
      photoRow.filename ||
      `sweet-studio-${fileId}.jpg`
    ).replace(/[^a-zA-Z0-9._-]/g, "_");

    const headers = new Headers();
    headers.set(
      "Content-Type",
      photoRow.mime_type || driveRes.headers.get("content-type") || "image/jpeg"
    );
    headers.set("Cache-Control", "private, max-age=3600, stale-while-revalidate=86400");
    headers.set(
      "Content-Disposition",
      `${isDownload ? "attachment" : "inline"}; filename="${filename}"`
    );

    const contentLength = driveRes.headers.get("content-length");
    if (contentLength) headers.set("Content-Length", contentLength);

    return new NextResponse(driveRes.body, {
      status: driveRes.status,
      headers,
    });
  } catch (err) {
    return jsonError(err);
  }
}
