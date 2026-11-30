import crypto from "crypto";
import { env } from "@/shared/config/env";
import { HttpError } from "@/shared/http/response";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;

function getEncryptionKeyBuffer(): Buffer {
  const raw = env.tokenEncryptionKey;
  if (!raw) {
    throw new HttpError(
      500,
      "TOKEN_ENCRYPTION_KEY belum dikonfigurasi di environment server."
    );
  }
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, "hex");
  }
  try {
    const b64 = Buffer.from(raw, "base64");
    if (b64.length === 32) return b64;
  } catch {
    // derive via sha256 below
  }
  return crypto.createHash("sha256").update(raw, "utf8").digest();
}

/**
 * Encrypts sensitive OAuth tokens using AES-256-GCM before persisting to Supabase.
 * Output format: v1:<iv_b64>:<tag_b64>:<ciphertext_b64>
 */
export function encryptSecretToken(plainText: string): string {
  const key = getEncryptionKeyBuffer();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plainText, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64")}:${tag.toString("base64")}:${encrypted.toString("base64")}`;
}

/**
 * Decrypts AES-256-GCM encrypted OAuth tokens server-side only.
 */
export function decryptSecretToken(cipherPayload: string): string {
  if (!cipherPayload || !cipherPayload.startsWith("v1:")) {
    throw new HttpError(500, "Format token terenkripsi tidak valid.");
  }
  const parts = cipherPayload.split(":");
  if (parts.length !== 4) {
    throw new HttpError(500, "Struktur token terenkripsi rusak.");
  }
  const key = getEncryptionKeyBuffer();
  const iv = Buffer.from(parts[1], "base64");
  const tag = Buffer.from(parts[2], "base64");
  const ciphertext = Buffer.from(parts[3], "base64");

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

/**
 * Signs and verifies short-lived OAuth CSRF state tokens.
 */
export function createSignedOAuthState(actorId: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      actor: actorId,
      nonce: crypto.randomBytes(12).toString("hex"),
      exp: Date.now() + 10 * 60 * 1000,
    }),
    "utf8"
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", env.authSecret)
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySignedOAuthState(
  stateToken: string
): { actor: string } | null {
  if (!stateToken || !stateToken.includes(".")) return null;
  const [payload, sig] = stateToken.split(".");
  const expected = crypto
    .createHmac("sha256", env.authSecret)
    .update(payload)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    ) as { actor?: string; exp?: number };
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    return { actor: parsed.actor || "admin" };
  } catch {
    return null;
  }
}
