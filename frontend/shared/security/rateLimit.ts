import { NextRequest } from "next/server";
import { HttpError } from "@/shared/http/response";

interface BucketEntry {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, BucketEntry>();

export function getClientIp(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for") || "";
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "unknown";
}

/**
 * Lightweight sliding-window rate limiter for serverless route protection.
 */
export function enforceRateLimit(
  key: string,
  maxRequests = 60,
  windowMs = 60_000
): void {
  const now = Date.now();
  const entry = buckets.get(key);
  if (!entry || entry.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  if (entry.count >= maxRequests) {
    throw new HttpError(
      429,
      "Terlalu banyak permintaan. Silakan tunggu beberapa saat sebelum mencoba lagi."
    );
  }
  entry.count += 1;
}
