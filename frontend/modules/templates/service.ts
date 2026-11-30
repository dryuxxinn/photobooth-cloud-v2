import { getSupabaseServerClient } from "@/shared/supabase/server";
import { removeMediaObjects, uploadDataUrl } from "@/shared/supabase/storage";
import { isSupabaseConfigured } from "@/shared/config/env";
import {
  DEFAULT_FRAME_THEMES,
  DEFAULT_STICKER_OPTIONS,
  FULL_TEMPLATE_CATALOG,
  IMPOSITION_LAYOUTS,
} from "./catalog";
import { AR_PRESETS_CATALOG } from "@/modules/ar/presets";
import { TemplateOption } from "@/types/photobooth";

export async function listTemplatesWithOverlays(): Promise<{
  templates: TemplateOption[];
  frame_themes: typeof DEFAULT_FRAME_THEMES;
  sticker_options: typeof DEFAULT_STICKER_OPTIONS;
  ar_presets: typeof AR_PRESETS_CATALOG;
}> {
  const overlayMap = new Map<string, string>();

  if (isSupabaseConfigured()) {
    try {
      const supabase = getSupabaseServerClient();
      const { data } = await supabase
        .from("template_overlays")
        .select("template_id, public_url");
      if (data) {
        for (const row of data) {
          overlayMap.set(row.template_id, row.public_url);
        }
      }
    } catch {
      // gracefully fall back to catalog without overlays
    }
  }

  const templates = FULL_TEMPLATE_CATALOG.map((tpl) => {
    const customUrl = overlayMap.get(tpl.id) || null;
    return {
      ...tpl,
      has_custom_overlay: Boolean(customUrl),
      custom_overlay_url: customUrl,
    };
  });

  return {
    templates,
    frame_themes: DEFAULT_FRAME_THEMES,
    sticker_options: DEFAULT_STICKER_OPTIONS,
    ar_presets: AR_PRESETS_CATALOG,
  };
}

export async function uploadTemplateOverlay(
  templateId: string,
  imageDataUrl: string
): Promise<{
  success: true;
  template_id: string;
  overlay_url: string;
  message: string;
}> {
  const safeId = templateId.replace(/[^a-zA-Z0-9_-]/g, "");
  const storagePath = `overlays/${safeId}.png`;
  const uploaded = await uploadDataUrl(storagePath, imageDataUrl, "image/png");

  const supabase = getSupabaseServerClient();
  const { error } = await supabase.from("template_overlays").upsert(
    {
      template_id: safeId,
      storage_path: uploaded.path,
      public_url: uploaded.publicUrl,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "template_id" }
  );

  if (error) {
    throw new Error(`Gagal menyimpan metadata overlay: ${error.message}`);
  }

  return {
    success: true,
    template_id: safeId,
    overlay_url: uploaded.publicUrl,
    message: `Overlay kustom untuk template '${safeId}' berhasil diunggah.`,
  };
}

export async function deleteTemplateOverlay(templateId: string): Promise<{
  success: true;
  template_id: string;
  removed: boolean;
  message: string;
}> {
  const safeId = templateId.replace(/[^a-zA-Z0-9_-]/g, "");
  const supabase = getSupabaseServerClient();

  const { data: existing } = await supabase
    .from("template_overlays")
    .select("storage_path")
    .eq("template_id", safeId)
    .maybeSingle();

  if (existing?.storage_path) {
    await removeMediaObjects([existing.storage_path]);
  }

  await supabase.from("template_overlays").delete().eq("template_id", safeId);

  return {
    success: true,
    template_id: safeId,
    removed: Boolean(existing),
    message: existing
      ? `Overlay kustom '${safeId}' berhasil dihapus.`
      : `Tidak ada overlay kustom pada '${safeId}'.`,
  };
}

export function getImpositionLayoutsData() {
  return {
    layouts: IMPOSITION_LAYOUTS,
    default_media: {
      name: "4R Standard",
      inches: "4 x 6 inch",
      resolution_300dpi: [1200, 1800] as [number, number],
    },
  };
}
