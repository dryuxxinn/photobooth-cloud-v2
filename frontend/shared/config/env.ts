/**
 * Centralized environment configuration for Serverless Modular Monolith
 * (Vercel + Supabase Auth/DB + Google Drive 5 TB + Optional Local Mini PC Agent)
 *
 * SECURITY: Secret keys must NEVER use NEXT_PUBLIC_ prefix.
 */

export const env = {
  // Supabase
  supabaseUrl:
    process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "",
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "",
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || "",
  storageBucket:
    process.env.NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET || "photobooth-media",

  // Tenant Branding
  brandName:
    process.env.NEXT_PUBLIC_BRAND_NAME || "Sweet Studio Photobooth",
  publicBaseUrl: process.env.NEXT_PUBLIC_APP_URL || "",

  // Optional Local Hardware Agent (Mini PC camera/printer/upload queue)
  hardwareAgentUrl:
    process.env.NEXT_PUBLIC_HARDWARE_AGENT_URL || "http://localhost:8001",

  // Google Drive OAuth 2.0 (Server-side ONLY)
  googleClientId: (process.env.GOOGLE_CLIENT_ID || "").trim(),
  googleClientSecret: (process.env.GOOGLE_CLIENT_SECRET || "").trim(),
  googleRedirectUri: (process.env.GOOGLE_REDIRECT_URI || "").trim(),
  googleDriveRootFolderId: (process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID || "").trim(),

  // AES-256-GCM Token Encryption Key (32-byte hex or base64 or passphrase)
  tokenEncryptionKey: (process.env.TOKEN_ENCRYPTION_KEY || "").trim(),

  // Auth (Supabase Auth primary + optional bootstrap email mapping)
  authSecret:
    process.env.AUTH_SECRET || "dryu-sweet-photobooth-secret-token-key-2026",
  adminEmail: (process.env.ADMIN_EMAIL || "admin@sweetstudio.local").trim(),
  cashierEmail: (process.env.CASHIER_EMAIL || "user@sweetstudio.local").trim(),
  adminUsername: process.env.ADMIN_USERNAME || "admin",
  adminPassword: process.env.ADMIN_PASSWORD || "admin",
  cashierUsername: process.env.CASHIER_USERNAME || "user",
  cashierPassword: process.env.CASHIER_PASSWORD || "user",
  allowLegacyAuthFallback:
    (process.env.ALLOW_LEGACY_AUTH_FALLBACK || "false").toLowerCase() === "true",

  // DOKU Payment Gateway
  dokuClientId: (process.env.DOKU_CLIENT_ID || "").trim(),
  dokuSecretKey: (process.env.DOKU_SECRET_KEY || "").trim(),
  dokuSharedKey: (process.env.DOKU_SHARED_KEY || "").trim(),
  dokuMerchantId: (process.env.DOKU_MERCHANT_ID || "").trim(),
  dokuMerchantName:
    process.env.DOKU_MERCHANT_NAME || "Sweet Studio Photobooth",
  dokuIsProduction:
    (process.env.DOKU_IS_PRODUCTION || "true").toLowerCase() === "true",
  dokuQrisExpiryMinutes: Number(process.env.DOKU_QRIS_EXPIRY_MINUTES || "5"),
} as const;

export function isSupabaseConfigured(): boolean {
  return Boolean(
    env.supabaseUrl && (env.supabaseServiceRoleKey || env.supabaseAnonKey)
  );
}

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(env.googleClientId && env.googleClientSecret);
}
