import { getSupabaseServerClient } from "@/shared/supabase/server";

export interface StorageIntegrationRow {
  id: string;
  provider: string;
  account_email: string | null;
  encrypted_access_token: string | null;
  encrypted_refresh_token: string | null;
  token_expires_at: string | null;
  connection_status: "connected" | "disconnected" | "expired" | "revoked" | "error";
  root_folder_id: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

export interface StorageFolderRow {
  id: string;
  device_id: string | null;
  folder_type: string;
  folder_key: string;
  folder_name: string;
  google_drive_folder_id: string;
  parent_folder_id: string | null;
  created_at: string;
}

export interface UploadJobRow {
  id: string;
  photo_id: string;
  device_id: string | null;
  idempotency_key: string;
  upload_status: "pending" | "uploading" | "completed" | "failed";
  upload_progress: number;
  retry_count: number;
  error_message: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface UploadLogRow {
  id: string;
  upload_job_id: string;
  event_type: string;
  message: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export async function getGoogleIntegrationRow(): Promise<StorageIntegrationRow | null> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from("storage_integrations")
    .select("*")
    .eq("provider", "google_drive")
    .maybeSingle();
  if (error) {
    throw new Error(`Gagal membaca status Google Drive: ${error.message}`);
  }
  return (data as StorageIntegrationRow) || null;
}

export async function upsertGoogleIntegrationRow(
  patch: Partial<StorageIntegrationRow>
): Promise<StorageIntegrationRow> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from("storage_integrations")
    .upsert(
      {
        provider: "google_drive",
        ...patch,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "provider" }
    )
    .select("*")
    .single();
  if (error) {
    throw new Error(`Gagal menyimpan integrasi Google Drive: ${error.message}`);
  }
  return data as StorageIntegrationRow;
}

export async function findCachedFolderByKey(
  folderKey: string
): Promise<StorageFolderRow | null> {
  const supabase = getSupabaseServerClient();
  const { data } = await supabase
    .from("storage_folders")
    .select("*")
    .eq("folder_key", folderKey)
    .maybeSingle();
  return (data as StorageFolderRow) || null;
}

export async function saveCachedFolder(params: {
  device_id: string | null;
  folder_type: string;
  folder_key: string;
  folder_name: string;
  google_drive_folder_id: string;
  parent_folder_id: string | null;
}): Promise<StorageFolderRow> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from("storage_folders")
    .upsert(params, { onConflict: "folder_key" })
    .select("*")
    .single();
  if (error) {
    throw new Error(`Gagal menyimpan cache folder: ${error.message}`);
  }
  return data as StorageFolderRow;
}

export async function upsertDrivePhotoMetadata(params: {
  id: string;
  session_id: string;
  device_id: string | null;
  filename: string;
  original_filename: string;
  storage_folder_id: string;
  file_size: number;
  mime_type: string;
  photo_type: "original" | "final" | "thumbnail" | "gif";
  photo_index: number;
  upload_status: "pending" | "uploading" | "completed" | "failed";
}): Promise<void> {
  const supabase = getSupabaseServerClient();
  const { error } = await supabase.from("photos").upsert(
    {
      id: params.id,
      session_id: params.session_id,
      device_id: params.device_id,
      filename: params.filename,
      original_filename: params.original_filename,
      original_path: `gdrive://${params.storage_folder_id}/${params.filename}`,
      storage_provider: "google_drive",
      storage_folder_id: params.storage_folder_id,
      file_size: params.file_size,
      mime_type: params.mime_type,
      photo_type: params.photo_type,
      photo_index: params.photo_index,
      upload_status: params.upload_status,
      created_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );
  if (error) {
    throw new Error(`Gagal menyimpan metadata foto: ${error.message}`);
  }
}

export async function markPhotoUploadCompleted(params: {
  photo_id: string;
  storage_file_id: string;
  storage_folder_id?: string | null;
  file_size?: number;
  session_id?: string;
  photo_type?: string;
}): Promise<void> {
  const supabase = getSupabaseServerClient();
  const nowIso = new Date().toISOString();

  // Secure internal delivery endpoint path (resolved with gallery token at runtime)
  const { error } = await supabase
    .from("photos")
    .update({
      storage_provider: "google_drive",
      storage_file_id: params.storage_file_id,
      storage_folder_id: params.storage_folder_id || undefined,
      file_size: params.file_size,
      upload_status: "completed",
      uploaded_at: nowIso,
      original_path: `gdrive://${params.storage_file_id}`,
    })
    .eq("id", params.photo_id);

  if (error) {
    throw new Error(`Gagal memperbarui metadata foto Drive: ${error.message}`);
  }

  // Also sync session strip/gif reference if photo_type is final or gif
  if (params.session_id && params.photo_type === "final") {
    await supabase
      .from("sessions")
      .update({ processed_path: `gdrive://${params.storage_file_id}` })
      .eq("id", params.session_id);
  } else if (params.session_id && params.photo_type === "gif") {
    await supabase
      .from("sessions")
      .update({ gif_path: `gdrive://${params.storage_file_id}` })
      .eq("id", params.session_id);
  }
}

export async function findUploadJobByIdempotencyKey(
  idempotencyKey: string
): Promise<UploadJobRow | null> {
  const supabase = getSupabaseServerClient();
  const { data } = await supabase
    .from("upload_jobs")
    .select("*")
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();
  return (data as UploadJobRow) || null;
}

export async function findUploadJobById(
  jobId: string
): Promise<UploadJobRow | null> {
  const supabase = getSupabaseServerClient();
  const { data } = await supabase
    .from("upload_jobs")
    .select("*")
    .eq("id", jobId)
    .maybeSingle();
  return (data as UploadJobRow) || null;
}

export async function createOrGetUploadJob(params: {
  photo_id: string;
  device_id: string | null;
  idempotency_key: string;
}): Promise<UploadJobRow> {
  const existing = await findUploadJobByIdempotencyKey(params.idempotency_key);
  if (existing) {
    return existing;
  }

  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from("upload_jobs")
    .insert({
      photo_id: params.photo_id,
      device_id: params.device_id,
      idempotency_key: params.idempotency_key,
      upload_status: "uploading",
      upload_progress: 0,
      retry_count: 0,
      started_at: new Date().toISOString(),
    })
    .select("*")
    .single();
  if (error) {
    throw new Error(`Gagal membuat upload job: ${error.message}`);
  }
  return data as UploadJobRow;
}

export async function updateUploadJob(
  jobId: string,
  patch: Partial<UploadJobRow>
): Promise<UploadJobRow> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from("upload_jobs")
    .update(patch)
    .eq("id", jobId)
    .select("*")
    .single();
  if (error) {
    throw new Error(`Gagal memperbarui upload job: ${error.message}`);
  }
  return data as UploadJobRow;
}

export async function insertUploadLog(params: {
  upload_job_id: string;
  event_type: string;
  message: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  const supabase = getSupabaseServerClient();
  await supabase.from("upload_logs").insert({
    upload_job_id: params.upload_job_id,
    event_type: params.event_type,
    message: params.message,
    metadata: params.metadata || {},
  });
}

export async function queryUploadJobsWithDetails(filters: {
  status?: string;
  device_id?: string;
  limit?: number;
}): Promise<any[]> {
  const supabase = getSupabaseServerClient();
  let query = supabase
    .from("upload_jobs")
    .select(
      `
      *,
      photos (id, session_id, filename, original_filename, photo_type, storage_file_id, storage_folder_id, file_size, mime_type, upload_status, uploaded_at),
      devices (id, device_code, name)
      `
    )
    .order("created_at", { ascending: false })
    .limit(filters.limit || 100);

  if (filters.status && filters.status !== "all") {
    query = query.eq("upload_status", filters.status);
  }
  if (filters.device_id && filters.device_id !== "all") {
    query = query.eq("device_id", filters.device_id);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Gagal memuat upload jobs: ${error.message}`);
  }
  return data || [];
}

export async function queryPhotosArchive(filters: {
  device_id?: string;
  session_id?: string;
  photo_type?: string;
  date?: string;
  limit?: number;
}): Promise<{
  photos: any[];
  stats: {
    totalFiles: number;
    uploadedDrivePhotos: number;
    pendingUploads: number;
    uploadingCount: number;
    completedCount: number;
    failedCount: number;
  };
}> {
  const supabase = getSupabaseServerClient();

  let photoQuery = supabase
    .from("photos")
    .select("*, devices(id, device_code, name)")
    .order("created_at", { ascending: false })
    .limit(filters.limit || 120);

  if (filters.device_id && filters.device_id !== "all") {
    photoQuery = photoQuery.eq("device_id", filters.device_id);
  }
  if (filters.session_id) {
    photoQuery = photoQuery.ilike("session_id", `%${filters.session_id}%`);
  }
  if (filters.photo_type && filters.photo_type !== "all") {
    photoQuery = photoQuery.eq("photo_type", filters.photo_type);
  }
  if (filters.date) {
    photoQuery = photoQuery
      .gte("created_at", `${filters.date}T00:00:00.000Z`)
      .lte("created_at", `${filters.date}T23:59:59.999Z`);
  }

  const [
    { data: photos },
    { count: totalFiles },
    { count: uploadedDrivePhotos },
    { count: pendingUploads },
    { count: uploadingCount },
    { count: completedCount },
    { count: failedCount },
  ] = await Promise.all([
    photoQuery,
    supabase.from("photos").select("*", { count: "exact", head: true }),
    supabase
      .from("photos")
      .select("*", { count: "exact", head: true })
      .eq("storage_provider", "google_drive")
      .eq("upload_status", "completed"),
    supabase
      .from("upload_jobs")
      .select("*", { count: "exact", head: true })
      .eq("upload_status", "pending"),
    supabase
      .from("upload_jobs")
      .select("*", { count: "exact", head: true })
      .eq("upload_status", "uploading"),
    supabase
      .from("upload_jobs")
      .select("*", { count: "exact", head: true })
      .eq("upload_status", "completed"),
    supabase
      .from("upload_jobs")
      .select("*", { count: "exact", head: true })
      .eq("upload_status", "failed"),
  ]);

  return {
    photos: photos || [],
    stats: {
      totalFiles: totalFiles || 0,
      uploadedDrivePhotos: uploadedDrivePhotos || 0,
      pendingUploads: pendingUploads || 0,
      uploadingCount: uploadingCount || 0,
      completedCount: completedCount || 0,
      failedCount: failedCount || 0,
    },
  };
}
