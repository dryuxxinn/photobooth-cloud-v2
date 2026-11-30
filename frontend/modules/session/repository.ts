import { getSupabaseServerClient } from "@/shared/supabase/server";
import {
  BoothOperatorConfig,
  PhotoItem,
  PrintJobRecord,
  SessionDetail,
  SessionState,
} from "@/types/photobooth";

export interface SessionRow {
  id: string;
  customer_name: string | null;
  status: string;
  photos_required: number;
  template_id: string | null;
  frame_color: string | null;
  filter_name: string | null;
  sticker_id: string | null;
  ar_preset_id: string | null;
  selected_photo_ids: string[] | null;
  processed_path: string | null;
  processed_url: string | null;
  gif_path: string | null;
  gif_url: string | null;
  cloud_share_url: string | null;
  gallery_access_token?: string | null;
  device_id?: string | null;
  started_at: string;
  completed_at: string | null;
  error_message: string | null;
  payment_amount: number;
  payment_method: string;
  payment_status: string;
  payment_ref: string | null;
}

export interface PhotoRow {
  id: string;
  session_id: string;
  filename: string;
  original_path: string;
  original_url: string | null;
  processed_path: string | null;
  thumbnail_path: string | null;
  thumbnail_url: string | null;
  preview_url: string | null;
  storage_provider?: string | null;
  storage_file_id?: string | null;
  storage_folder_id?: string | null;
  photo_type?: string | null;
  upload_status?: string | null;
  file_size?: number | null;
  photo_index: number;
  created_at: string;
}

function buildPrivateGalleryFileUrl(
  sessionId: string,
  fileId: string,
  token?: string | null
): string {
  const q = token ? `?t=${encodeURIComponent(token)}` : "";
  return `/api/gallery/${encodeURIComponent(sessionId)}/file/${encodeURIComponent(fileId)}${q}`;
}

function mapPhotoRow(p: PhotoRow, galleryToken?: string | null): PhotoItem {
  const isDrive =
    p.storage_provider === "google_drive" && Boolean(p.storage_file_id);
  const resolvedUrl = isDrive
    ? buildPrivateGalleryFileUrl(p.session_id, p.storage_file_id!, galleryToken)
    : p.original_url;

  return {
    id: `photo_${p.photo_index}`,
    photo_id: p.id,
    filename: p.filename,
    original_path: p.original_path,
    thumbnail_path: p.thumbnail_path,
    original_url: resolvedUrl,
    thumbnail_url: isDrive ? resolvedUrl : p.thumbnail_url || resolvedUrl,
    preview_url: isDrive ? resolvedUrl : p.preview_url || resolvedUrl,
    storage_provider: p.storage_provider || "supabase",
    storage_file_id: p.storage_file_id || null,
    storage_folder_id: p.storage_folder_id || null,
    photo_type: p.photo_type || "original",
    upload_status: p.upload_status || "completed",
    file_size: p.file_size ?? null,
    created_at: p.created_at,
    index: p.photo_index,
  };
}

function mapSessionRow(row: SessionRow, photos: PhotoRow[]): SessionDetail {
  const token = row.gallery_access_token || null;
  const originalPhotos = photos.filter(
    (p) => !p.photo_type || p.photo_type === "original"
  );
  const finalPhoto = photos.find(
    (p) => p.photo_type === "final" && p.storage_file_id
  );
  const gifPhoto = photos.find(
    (p) => p.photo_type === "gif" && p.storage_file_id
  );

  const resolvedProcessedUrl =
    finalPhoto?.storage_file_id
      ? buildPrivateGalleryFileUrl(row.id, finalPhoto.storage_file_id, token)
      : row.processed_path?.startsWith("gdrive://")
      ? buildPrivateGalleryFileUrl(
          row.id,
          row.processed_path.replace("gdrive://", ""),
          token
        )
      : row.processed_url;

  const resolvedGifUrl =
    gifPhoto?.storage_file_id
      ? buildPrivateGalleryFileUrl(row.id, gifPhoto.storage_file_id, token)
      : row.gif_path?.startsWith("gdrive://")
      ? buildPrivateGalleryFileUrl(
          row.id,
          row.gif_path.replace("gdrive://", ""),
          token
        )
      : row.gif_url;

  return {
    session_id: row.id,
    customer_name: row.customer_name,
    status: (row.status?.toUpperCase() || "IDLE") as SessionState,
    photos_required: row.photos_required || 3,
    photos_taken: originalPhotos.length,
    photos: originalPhotos
      .slice()
      .sort((a, b) => a.photo_index - b.photo_index)
      .map((p) => mapPhotoRow(p, token)),
    selected_photo_ids: Array.isArray(row.selected_photo_ids)
      ? row.selected_photo_ids
      : null,
    template_id: row.template_id,
    frame_color: row.frame_color || "cream",
    filter_name: row.filter_name || "original",
    sticker_id: row.sticker_id || "sweet_bows",
    ar_preset_id: row.ar_preset_id,
    processed_image_path: row.processed_path,
    processed_image_url: resolvedProcessedUrl,
    gif_path: row.gif_path,
    gif_url: resolvedGifUrl,
    cloud_share_url: row.cloud_share_url,
    gallery_access_token: token,
    device_id: row.device_id || null,
    started_at: row.started_at,
    completed_at: row.completed_at,
    error_message: row.error_message,
    payment_amount: row.payment_amount ?? 0,
    payment_method: row.payment_method || "QRIS",
    payment_status: row.payment_status || "PAID",
    payment_ref: row.payment_ref,
  };
}

export async function findSessionById(
  sessionId: string
): Promise<SessionDetail | null> {
  const supabase = getSupabaseServerClient();
  const { data: row, error } = await supabase
    .from("sessions")
    .select("*")
    .eq("id", sessionId)
    .maybeSingle();

  if (error) throw new Error(`Gagal membaca sesi: ${error.message}`);
  if (!row) return null;

  const { data: photos } = await supabase
    .from("photos")
    .select("*")
    .eq("session_id", sessionId)
    .order("photo_index", { ascending: true });

  return mapSessionRow(row as SessionRow, (photos || []) as PhotoRow[]);
}

export async function findActiveSession(): Promise<SessionDetail | null> {
  const supabase = getSupabaseServerClient();
  const activeStates = [
    "STARTED",
    "CAPTURING",
    "PROCESSING",
    "PREVIEW",
    "PRINTING",
  ];
  const { data: row, error } = await supabase
    .from("sessions")
    .select("*")
    .in("status", activeStates)
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw new Error(`Gagal memeriksa sesi aktif: ${error.message}`);
  if (!row) return null;

  const { data: photos } = await supabase
    .from("photos")
    .select("*")
    .eq("session_id", row.id)
    .order("photo_index", { ascending: true });

  return mapSessionRow(row as SessionRow, (photos || []) as PhotoRow[]);
}

export async function upsertSession(
  record: Partial<SessionRow> & { id: string }
): Promise<void> {
  const supabase = getSupabaseServerClient();
  const { error } = await supabase
    .from("sessions")
    .upsert(record, { onConflict: "id" });
  if (error) throw new Error(`Gagal menyimpan sesi: ${error.message}`);
}

export async function updateSessionFields(
  sessionId: string,
  fields: Partial<SessionRow>
): Promise<void> {
  const supabase = getSupabaseServerClient();
  const { error } = await supabase
    .from("sessions")
    .update(fields)
    .eq("id", sessionId);
  if (error) throw new Error(`Gagal memperbarui sesi: ${error.message}`);
}

export async function abortAllActiveSessions(): Promise<void> {
  const supabase = getSupabaseServerClient();
  const activeStates = [
    "STARTED",
    "CAPTURING",
    "PROCESSING",
    "PREVIEW",
    "PRINTING",
  ];
  await supabase
    .from("sessions")
    .update({ status: "ABORTED", completed_at: new Date().toISOString() })
    .in("status", activeStates);
}

export async function insertPhoto(photo: PhotoRow): Promise<void> {
  const supabase = getSupabaseServerClient();
  const { error } = await supabase
    .from("photos")
    .upsert(photo, { onConflict: "id" });
  if (error) throw new Error(`Gagal menyimpan foto: ${error.message}`);
}

export async function deleteLastPhoto(
  sessionId: string
): Promise<PhotoRow | null> {
  const supabase = getSupabaseServerClient();
  const { data: rows } = await supabase
    .from("photos")
    .select("*")
    .eq("session_id", sessionId)
    .order("photo_index", { ascending: false })
    .limit(1);

  const last = rows?.[0] as PhotoRow | undefined;
  if (!last) return null;

  await supabase.from("photos").delete().eq("id", last.id);
  return last;
}

export async function listRecentSessions(
  limit = 25
): Promise<SessionDetail[]> {
  const supabase = getSupabaseServerClient();
  const { data: rows, error } = await supabase
    .from("sessions")
    .select("*")
    .order("started_at", { ascending: false })
    .limit(limit);

  if (error) throw new Error(`Gagal mengambil riwayat sesi: ${error.message}`);
  if (!rows || rows.length === 0) return [];

  const sessionIds = rows.map((r) => r.id);
  const { data: allPhotos } = await supabase
    .from("photos")
    .select("*")
    .in("session_id", sessionIds)
    .order("photo_index", { ascending: true });

  const photosBySession = new Map<string, PhotoRow[]>();
  for (const p of (allPhotos || []) as PhotoRow[]) {
    const list = photosBySession.get(p.session_id) || [];
    list.push(p);
    photosBySession.set(p.session_id, list);
  }

  return (rows as SessionRow[]).map((r) =>
    mapSessionRow(r, photosBySession.get(r.id) || [])
  );
}

export async function getOperatorConfigFromDb(): Promise<
  Partial<BoothOperatorConfig>
> {
  const supabase = getSupabaseServerClient();
  const { data } = await supabase
    .from("booth_settings")
    .select("value_json")
    .eq("key", "operator_config")
    .maybeSingle();

  if (data?.value_json && typeof data.value_json === "object") {
    return data.value_json as Partial<BoothOperatorConfig>;
  }
  return {};
}

export async function saveOperatorConfigToDb(
  patch: Partial<BoothOperatorConfig>
): Promise<Partial<BoothOperatorConfig>> {
  const current = await getOperatorConfigFromDb();
  const merged = { ...current, ...patch };
  const supabase = getSupabaseServerClient();
  const { error } = await supabase.from("booth_settings").upsert(
    {
      key: "operator_config",
      value_json: merged,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "key" }
  );
  if (error) {
    throw new Error(`Gagal menyimpan konfigurasi operator: ${error.message}`);
  }
  return merged;
}

export async function insertPrintJob(job: PrintJobRecord): Promise<void> {
  const supabase = getSupabaseServerClient();
  const { error } = await supabase
    .from("print_jobs")
    .upsert(job, { onConflict: "id" });
  if (error) throw new Error(`Gagal mencatat print job: ${error.message}`);
}

export async function listPrintJobsFromDb(
  sessionId?: string
): Promise<PrintJobRecord[]> {
  const supabase = getSupabaseServerClient();
  let query = supabase
    .from("print_jobs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(50);

  if (sessionId) {
    query = query.eq("session_id", sessionId);
  }

  const { data, error } = await query;
  if (error) throw new Error(`Gagal mengambil print jobs: ${error.message}`);
  return (data || []) as PrintJobRecord[];
}
