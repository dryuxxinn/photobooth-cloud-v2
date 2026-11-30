import { env } from "@/shared/config/env";
import { getSupabaseServerClient } from "@/shared/supabase/server";

export interface UploadResult {
  path: string;
  publicUrl: string;
}

/**
 * Parses a base64 Data URL (e.g. "data:image/jpeg;base64,...") or raw base64 string into Buffer + mimeType.
 */
export function decodeBase64Image(
  dataUrl: string,
  defaultMime = "image/jpeg"
): { buffer: Buffer; mimeType: string; ext: string } {
  const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl.trim());
  const mimeType = match ? match[1] : defaultMime;
  const rawBase64 = match ? match[2] : dataUrl.trim();
  const buffer = Buffer.from(rawBase64, "base64");

  let ext = "jpg";
  if (mimeType.includes("png")) ext = "png";
  else if (mimeType.includes("gif")) ext = "gif";
  else if (mimeType.includes("webp")) ext = "webp";

  return { buffer, mimeType, ext };
}

/**
 * Uploads binary media to Supabase Storage public bucket and returns CDN URL.
 */
export async function uploadMediaBuffer(
  storagePath: string,
  buffer: Buffer | Uint8Array,
  contentType: string
): Promise<UploadResult> {
  const supabase = getSupabaseServerClient();
  const bucket = env.storageBucket;

  const { error } = await supabase.storage
    .from(bucket)
    .upload(storagePath, buffer, {
      contentType,
      upsert: true,
      cacheControl: "31536000",
    });

  if (error) {
    throw new Error(`Gagal mengunggah media ke Supabase Storage: ${error.message}`);
  }

  const { data } = supabase.storage.from(bucket).getPublicUrl(storagePath);
  return {
    path: storagePath,
    publicUrl: data.publicUrl,
  };
}

/**
 * Uploads a base64 Data URL directly to Supabase Storage.
 */
export async function uploadDataUrl(
  storagePath: string,
  dataUrl: string,
  defaultMime = "image/jpeg"
): Promise<UploadResult> {
  const { buffer, mimeType } = decodeBase64Image(dataUrl, defaultMime);
  return uploadMediaBuffer(storagePath, buffer, mimeType);
}

/**
 * Removes one or more objects from Supabase Storage.
 */
export async function removeMediaObjects(paths: string[]): Promise<void> {
  if (!paths.length) return;
  const supabase = getSupabaseServerClient();
  await supabase.storage.from(env.storageBucket).remove(paths);
}
