import crypto from "crypto";
import { getSupabaseServerClient } from "@/shared/supabase/server";

export interface DeviceRecord {
  id: string;
  device_code: string;
  name: string;
  api_key_prefix: string;
  is_active: boolean;
  retention_days: number;
  last_seen_at: string | null;
  created_at: string;
}

export function hashDeviceApiKey(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey, "utf8").digest("hex");
}

export async function listDevicesFromDb(): Promise<DeviceRecord[]> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from("devices")
    .select(
      "id, device_code, name, api_key_prefix, is_active, retention_days, last_seen_at, created_at"
    )
    .order("created_at", { ascending: true });
  if (error) throw new Error(`Gagal memuat daftar device: ${error.message}`);
  return (data || []) as DeviceRecord[];
}

export async function findDeviceByCode(
  deviceCode: string
): Promise<DeviceRecord | null> {
  const supabase = getSupabaseServerClient();
  const { data } = await supabase
    .from("devices")
    .select(
      "id, device_code, name, api_key_prefix, is_active, retention_days, last_seen_at, created_at"
    )
    .eq("device_code", deviceCode)
    .maybeSingle();
  return (data as DeviceRecord) || null;
}

export async function findDeviceById(
  deviceId: string
): Promise<DeviceRecord | null> {
  const supabase = getSupabaseServerClient();
  const { data } = await supabase
    .from("devices")
    .select(
      "id, device_code, name, api_key_prefix, is_active, retention_days, last_seen_at, created_at"
    )
    .eq("id", deviceId)
    .maybeSingle();
  return (data as DeviceRecord) || null;
}

export async function findDeviceByApiKeyHash(
  apiKeyHash: string
): Promise<DeviceRecord | null> {
  const supabase = getSupabaseServerClient();
  const { data } = await supabase
    .from("devices")
    .select(
      "id, device_code, name, api_key_prefix, is_active, retention_days, last_seen_at, created_at"
    )
    .eq("api_key_hash", apiKeyHash)
    .eq("is_active", true)
    .maybeSingle();
  return (data as DeviceRecord) || null;
}

export async function createDeviceInDb(params: {
  device_code: string;
  name: string;
  retention_days?: number;
  api_key_hash: string;
  api_key_prefix: string;
}): Promise<DeviceRecord> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from("devices")
    .insert({
      device_code: params.device_code,
      name: params.name,
      retention_days: params.retention_days ?? 7,
      api_key_hash: params.api_key_hash,
      api_key_prefix: params.api_key_prefix,
      is_active: true,
    })
    .select(
      "id, device_code, name, api_key_prefix, is_active, retention_days, last_seen_at, created_at"
    )
    .single();
  if (error) throw new Error(`Gagal mendaftarkan device: ${error.message}`);
  return data as DeviceRecord;
}

export async function updateDeviceInDb(
  deviceId: string,
  patch: {
    name?: string;
    is_active?: boolean;
    retention_days?: number;
    api_key_hash?: string;
    api_key_prefix?: string;
    last_seen_at?: string;
  }
): Promise<DeviceRecord> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from("devices")
    .update(patch)
    .eq("id", deviceId)
    .select(
      "id, device_code, name, api_key_prefix, is_active, retention_days, last_seen_at, created_at"
    )
    .single();
  if (error) throw new Error(`Gagal memperbarui device: ${error.message}`);
  return data as DeviceRecord;
}
