import crypto from "crypto";
import { NextRequest } from "next/server";
import { HttpError } from "@/shared/http/response";
import {
  createDeviceInDb,
  DeviceRecord,
  findDeviceByApiKeyHash,
  findDeviceByCode,
  findDeviceById,
  hashDeviceApiKey,
  listDevicesFromDb,
  updateDeviceInDb,
} from "./repository";

function generateDeviceApiKey(): {
  rawKey: string;
  keyHash: string;
  keyPrefix: string;
} {
  const rawKey = `dryu_dev_${crypto.randomBytes(24).toString("hex")}`;
  return {
    rawKey,
    keyHash: hashDeviceApiKey(rawKey),
    keyPrefix: `${rawKey.slice(0, 16)}...`,
  };
}

export async function registerBoothDevice(params: {
  device_code: string;
  name: string;
  retention_days?: number;
}): Promise<{ device: DeviceRecord; api_key: string }> {
  const cleanCode = params.device_code.trim().replace(/[^a-zA-Z0-9_-]/g, "");
  if (!cleanCode) {
    throw new HttpError(400, "device_code tidak valid.");
  }

  const existing = await findDeviceByCode(cleanCode);
  if (existing) {
    throw new HttpError(409, `Device '${cleanCode}' sudah terdaftar.`);
  }

  const { rawKey, keyHash, keyPrefix } = generateDeviceApiKey();
  const device = await createDeviceInDb({
    device_code: cleanCode,
    name: params.name.trim() || cleanCode,
    retention_days: Math.max(1, Number(params.retention_days || 7)),
    api_key_hash: keyHash,
    api_key_prefix: keyPrefix,
  });

  return { device, api_key: rawKey };
}

export async function rotateDeviceApiKey(
  deviceId: string
): Promise<{ device: DeviceRecord; api_key: string }> {
  const existing = await findDeviceById(deviceId);
  if (!existing) {
    throw new HttpError(404, "Device tidak ditemukan.");
  }
  const { rawKey, keyHash, keyPrefix } = generateDeviceApiKey();
  const device = await updateDeviceInDb(deviceId, {
    api_key_hash: keyHash,
    api_key_prefix: keyPrefix,
  });
  return { device, api_key: rawKey };
}

export async function updateDeviceSettings(
  deviceId: string,
  patch: { name?: string; is_active?: boolean; retention_days?: number }
): Promise<DeviceRecord> {
  return updateDeviceInDb(deviceId, patch);
}

/**
 * Authenticates an incoming Mini PC request using `X-Device-Key` header.
 */
export async function requireAuthorizedDevice(
  req: NextRequest
): Promise<DeviceRecord> {
  const rawKey = (req.headers.get("x-device-key") || "").trim();
  if (!rawKey) {
    throw new HttpError(401, "Header X-Device-Key wajib disertakan.");
  }

  const keyHash = hashDeviceApiKey(rawKey);
  const device = await findDeviceByApiKeyHash(keyHash);
  if (!device) {
    throw new HttpError(403, "Device API Key tidak valid atau dinonaktifkan.");
  }

  // Update heartbeat non-blockingly
  updateDeviceInDb(device.id, { last_seen_at: new Date().toISOString() }).catch(
    () => null
  );

  return device;
}

export { listDevicesFromDb, findDeviceByCode, findDeviceById };
export type { DeviceRecord };
