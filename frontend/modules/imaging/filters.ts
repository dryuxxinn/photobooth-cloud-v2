import crypto from "crypto";
import { getSupabaseServerClient } from "@/shared/supabase/server";
import { CustomFilterPreset } from "@/types/photobooth";

export async function listCustomFiltersFromDb(
  onlyActive = false
): Promise<CustomFilterPreset[]> {
  const supabase = getSupabaseServerClient();
  let query = supabase
    .from("custom_filter_presets")
    .select("*")
    .order("created_at", { ascending: true });

  if (onlyActive) {
    query = query.eq("is_active", true);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Gagal memuat custom filter presets: ${error.message}`);
  }

  return (data || []).map((r: any) => ({
    id: r.id,
    name: r.name,
    brightness: Number(r.brightness ?? 1.0),
    contrast: Number(r.contrast ?? 1.0),
    saturation: Number(r.saturation ?? 1.0),
    temperature: Number(r.temperature ?? 1.0),
    tint: Number(r.tint ?? 1.0),
    smoothness: Number(r.smoothness ?? 0.0),
    is_active: Boolean(r.is_active),
    params: {
      brightness: Number(r.brightness ?? 1.0),
      contrast: Number(r.contrast ?? 1.0),
      saturation: Number(r.saturation ?? 1.0),
      temperature: Number(r.temperature ?? 1.0),
      tint: Number(r.tint ?? 1.0),
      smoothness: Number(r.smoothness ?? 0.0),
    },
    created_at: r.created_at,
    updated_at: r.updated_at,
  }));
}

export async function saveCustomFilterToDb(
  preset: Partial<CustomFilterPreset>
): Promise<CustomFilterPreset> {
  const nowIso = new Date().toISOString();
  const id = preset.id || `filter_${crypto.randomBytes(4).toString("hex")}`;
  const p = preset.params || {};

  const row = {
    id,
    name: preset.name || "Custom Preset",
    brightness: Number(preset.brightness ?? p.brightness ?? 1.0),
    contrast: Number(preset.contrast ?? p.contrast ?? 1.0),
    saturation: Number(preset.saturation ?? p.saturation ?? 1.0),
    temperature: Number(preset.temperature ?? p.temperature ?? 1.0),
    tint: Number(preset.tint ?? p.tint ?? 1.0),
    smoothness: Number(preset.smoothness ?? p.smoothness ?? 0.0),
    is_active: preset.is_active !== false,
    updated_at: nowIso,
  };

  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from("custom_filter_presets")
    .upsert(row, { onConflict: "id" })
    .select("*")
    .single();

  if (error) {
    throw new Error(`Gagal menyimpan preset filter: ${error.message}`);
  }

  return {
    id: data.id,
    name: data.name,
    brightness: Number(data.brightness),
    contrast: Number(data.contrast),
    saturation: Number(data.saturation),
    temperature: Number(data.temperature),
    tint: Number(data.tint),
    smoothness: Number(data.smoothness),
    is_active: Boolean(data.is_active),
    params: {
      brightness: Number(data.brightness),
      contrast: Number(data.contrast),
      saturation: Number(data.saturation),
      temperature: Number(data.temperature),
      tint: Number(data.tint),
      smoothness: Number(data.smoothness),
    },
    created_at: data.created_at,
    updated_at: data.updated_at,
  };
}

export async function deleteCustomFilterFromDb(
  presetId: string
): Promise<boolean> {
  const supabase = getSupabaseServerClient();
  const { error, count } = await supabase
    .from("custom_filter_presets")
    .delete({ count: "exact" })
    .eq("id", presetId);
  if (error) {
    throw new Error(`Gagal menghapus preset filter: ${error.message}`);
  }
  return (count || 0) > 0;
}
