import crypto from "crypto";
import { NextRequest } from "next/server";
import { env, isSupabaseConfigured } from "@/shared/config/env";
import { HttpError } from "@/shared/http/response";
import {
  getSupabaseAuthClient,
  getSupabaseServerClient,
} from "@/shared/supabase/server";

export interface AuthUser {
  id?: string;
  username: string;
  email?: string;
  role: "admin" | "user";
  display_name: string;
  provider?: "supabase" | "legacy";
}

const TOKEN_EXPIRY_SECONDS = 86400 * 7;

function getLegacyAccounts(): Record<
  string,
  { username: string; password: string; role: "admin" | "user"; display_name: string }
> {
  return {
    [env.adminUsername.toLowerCase()]: {
      username: env.adminUsername.toLowerCase(),
      password: env.adminPassword,
      role: "admin",
      display_name: "Administrator (Owner)",
    },
    [env.cashierUsername.toLowerCase()]: {
      username: env.cashierUsername.toLowerCase(),
      password: env.cashierPassword,
      role: "user",
      display_name: "Petugas Booth (Kasir)",
    },
  };
}

function resolveLoginEmail(identifier: string): string {
  const clean = identifier.trim();
  if (clean.includes("@")) return clean.toLowerCase();
  if (clean.toLowerCase() === env.adminUsername.toLowerCase()) {
    return env.adminEmail.toLowerCase();
  }
  if (clean.toLowerCase() === env.cashierUsername.toLowerCase()) {
    return env.cashierEmail.toLowerCase();
  }
  return clean.toLowerCase();
}

function base64UrlEncode(buf: Buffer): string {
  return buf
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function base64UrlDecode(str: string): Buffer {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + "=".repeat(padLen), "base64");
}

export function generateAuthToken(payload: Record<string, unknown>): string {
  const raw = Buffer.from(JSON.stringify(payload), "utf-8");
  const sig = crypto
    .createHmac("sha256", env.authSecret)
    .update(raw)
    .digest();
  return `${base64UrlEncode(raw)}.${base64UrlEncode(sig)}`;
}

export function verifyAuthToken(token: string): Record<string, unknown> | null {
  if (!token || !token.includes(".")) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  try {
    const raw = base64UrlDecode(parts[0]);
    const sig = base64UrlDecode(parts[1]);
    const expected = crypto
      .createHmac("sha256", env.authSecret)
      .update(raw)
      .digest();

    if (
      sig.length !== expected.length ||
      !crypto.timingSafeEqual(sig, expected)
    ) {
      return null;
    }

    const payload = JSON.parse(raw.toString("utf-8")) as Record<string, unknown>;
    const exp = Number(payload.exp || 0);
    if (exp < Date.now() / 1000) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

async function resolveSupabaseUserRole(
  userId: string,
  email?: string,
  appMetadata?: Record<string, unknown>
): Promise<{ role: "admin" | "user"; display_name: string }> {
  try {
    const adminDb = getSupabaseServerClient();
    const { data } = await adminDb
      .from("user_roles")
      .select("role, display_name")
      .eq("user_id", userId)
      .maybeSingle();

    if (data?.role === "admin" || data?.role === "user") {
      return {
        role: data.role,
        display_name:
          data.display_name ||
          (data.role === "admin"
            ? "Administrator (Owner)"
            : "Petugas Booth (Kasir)"),
      };
    }
  } catch {
    // user_roles table might not exist yet before migration runs
  }

  const metaRole = String(appMetadata?.role || "").toLowerCase();
  if (metaRole === "admin") {
    return { role: "admin", display_name: "Administrator (Owner)" };
  }
  if (email && email.toLowerCase() === env.adminEmail.toLowerCase()) {
    return { role: "admin", display_name: "Administrator (Owner)" };
  }
  return { role: "user", display_name: email || "Petugas Booth" };
}

/**
 * Authenticates via Supabase Auth (primary).
 * Optionally falls back to env credentials ONLY if ALLOW_LEGACY_AUTH_FALLBACK=true or Supabase is unconfigured.
 */
export async function loginWithCredentials(
  identifier: string,
  password: string
): Promise<{
  success: true;
  token: string;
  refresh_token?: string;
  user: AuthUser;
}> {
  if (isSupabaseConfigured()) {
    const email = resolveLoginEmail(identifier);
    const authClient = getSupabaseAuthClient();
    const { data, error } = await authClient.auth.signInWithPassword({
      email,
      password,
    });

    if (!error && data.session && data.user) {
      const roleInfo = await resolveSupabaseUserRole(
        data.user.id,
        data.user.email,
        data.user.app_metadata
      );
      return {
        success: true,
        token: data.session.access_token,
        refresh_token: data.session.refresh_token,
        user: {
          id: data.user.id,
          username: data.user.email || identifier,
          email: data.user.email,
          role: roleInfo.role,
          display_name: roleInfo.display_name,
          provider: "supabase",
        },
      };
    }

    if (!env.allowLegacyAuthFallback) {
      throw new HttpError(
        401,
        error?.message || "Email atau password Supabase Auth salah."
      );
    }
  }

  // Fallback for local offline development without Supabase Auth
  const accounts = getLegacyAccounts();
  const account = accounts[identifier.trim().toLowerCase()];
  if (!account || account.password !== password) {
    throw new HttpError(
      401,
      "Username/Email atau password salah. Silakan coba lagi."
    );
  }

  const token = generateAuthToken({
    username: account.username,
    role: account.role,
    exp: Math.floor(Date.now() / 1000) + TOKEN_EXPIRY_SECONDS,
  });

  return {
    success: true,
    token,
    user: {
      username: account.username,
      role: account.role,
      display_name: account.display_name,
      provider: "legacy",
    },
  };
}

export function extractBearerToken(req: NextRequest): string {
  const authHeader = req.headers.get("authorization") || "";
  if (authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  return (req.headers.get("x-auth-token") || "").trim();
}

export async function getCurrentUserOptional(
  req: NextRequest
): Promise<AuthUser | null> {
  const token = extractBearerToken(req);
  if (!token) return null;

  // 1. Verify Supabase Auth JWT
  if (isSupabaseConfigured() && token.split(".").length === 3) {
    try {
      const serverClient = getSupabaseServerClient();
      const { data, error } = await serverClient.auth.getUser(token);
      if (!error && data.user) {
        const roleInfo = await resolveSupabaseUserRole(
          data.user.id,
          data.user.email,
          data.user.app_metadata
        );
        return {
          id: data.user.id,
          username: data.user.email || data.user.id,
          email: data.user.email,
          role: roleInfo.role,
          display_name: roleInfo.display_name,
          provider: "supabase",
        };
      }
    } catch {
      // fall through
    }
  }

  // 2. Verify legacy HMAC token (only when fallback enabled or Supabase unconfigured)
  if (env.allowLegacyAuthFallback || !isSupabaseConfigured()) {
    const decoded = verifyAuthToken(token);
    if (!decoded) return null;

    const username = String(decoded.username || "").toLowerCase();
    const account = getLegacyAccounts()[username];
    if (!account) return null;

    return {
      username: account.username,
      role: account.role,
      display_name: account.display_name,
      provider: "legacy",
    };
  }

  return null;
}

export async function requireUser(req: NextRequest): Promise<AuthUser> {
  const user = await getCurrentUserOptional(req);
  if (!user) {
    throw new HttpError(401, "Autentikasi gagal: Silakan masuk terlebih dahulu.");
  }
  return user;
}

export async function requireAdmin(req: NextRequest): Promise<AuthUser> {
  const user = await requireUser(req);
  if (user.role !== "admin") {
    throw new HttpError(
      403,
      "Akses ditolak: Fitur ini hanya dapat dikonfigurasi oleh Administrator."
    );
  }
  return user;
}
