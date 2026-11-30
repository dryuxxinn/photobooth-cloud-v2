import { env, isGoogleOAuthConfigured } from "@/shared/config/env";
import { HttpError } from "@/shared/http/response";
import {
  createSignedOAuthState,
  decryptSecretToken,
  encryptSecretToken,
  verifySignedOAuthState,
} from "./crypto";
import {
  buildGoogleOAuthUrl,
  createDriveResumableSession,
  exchangeGoogleAuthCode,
  fetchDriveAboutAndQuota,
  fetchDriveFileStream,
  getDriveFileMetadata,
  refreshGoogleAccessToken,
  resolveGoogleRedirectUri,
  revokeGoogleToken,
} from "./googleDriveClient";
import { ensureSessionPhotoFolder } from "./folderService";
import {
  createOrGetUploadJob,
  findUploadJobById,
  getGoogleIntegrationRow,
  insertUploadLog,
  markPhotoUploadCompleted,
  queryPhotosArchive,
  queryUploadJobsWithDetails,
  updateUploadJob,
  upsertDrivePhotoMetadata,
  upsertGoogleIntegrationRow,
} from "./repository";
import { DeviceRecord } from "@/modules/devices/public";

export function startGoogleOAuthFlow(
  actorId: string,
  requestOrigin: string
): { authUrl: string } {
  const redirectUri = resolveGoogleRedirectUri(requestOrigin);
  const state = createSignedOAuthState(actorId);
  const authUrl = buildGoogleOAuthUrl(state, redirectUri);
  return { authUrl };
}

export async function handleGoogleOAuthCallback(params: {
  code: string;
  state: string;
  requestOrigin: string;
}): Promise<{ accountEmail: string; actor: string }> {
  const verified = verifySignedOAuthState(params.state);
  if (!verified) {
    throw new HttpError(400, "OAuth state tidak valid atau sudah kedaluwarsa.");
  }

  const redirectUri = resolveGoogleRedirectUri(params.requestOrigin);
  const tokenRes = await exchangeGoogleAuthCode(params.code, redirectUri);
  const about = await fetchDriveAboutAndQuota(tokenRes.access_token);

  const existing = await getGoogleIntegrationRow();
  const refreshToSave = tokenRes.refresh_token
    ? encryptSecretToken(tokenRes.refresh_token)
    : existing?.encrypted_refresh_token || null;

  if (!refreshToSave) {
    throw new HttpError(
      400,
      "Google tidak mengembalikan refresh_token. Silakan hapus akses aplikasi di Google Account lalu hubungkan ulang."
    );
  }

  const expiresAt = new Date(
    Date.now() + Math.max(60, tokenRes.expires_in - 60) * 1000
  ).toISOString();

  await upsertGoogleIntegrationRow({
    account_email: about.accountEmail,
    encrypted_access_token: encryptSecretToken(tokenRes.access_token),
    encrypted_refresh_token: refreshToSave,
    token_expires_at: expiresAt,
    connection_status: "connected",
    root_folder_id: env.googleDriveRootFolderId || existing?.root_folder_id || null,
    last_error: null,
  });

  return { accountEmail: about.accountEmail, actor: verified.actor };
}

export async function disconnectGoogleDrive(): Promise<void> {
  const existing = await getGoogleIntegrationRow();
  if (existing?.encrypted_access_token) {
    try {
      const accessToken = decryptSecretToken(existing.encrypted_access_token);
      await revokeGoogleToken(accessToken);
    } catch {
      // ignore decryption/revoke failure during disconnect
    }
  }
  await upsertGoogleIntegrationRow({
    encrypted_access_token: null,
    encrypted_refresh_token: null,
    token_expires_at: null,
    connection_status: "disconnected",
    last_error: null,
  });
}

/**
 * Returns a valid Google Drive access token, refreshing automatically when near expiry.
 */
export async function getValidGoogleAccessToken(): Promise<{
  accessToken: string;
  accountEmail: string | null;
  rootFolderId: string | null;
}> {
  const row = await getGoogleIntegrationRow();
  if (!row || row.connection_status === "disconnected") {
    throw new HttpError(400, "Google Drive belum dihubungkan.");
  }

  const expiresMs = row.token_expires_at
    ? new Date(row.token_expires_at).getTime()
    : 0;

  if (row.encrypted_access_token && expiresMs > Date.now() + 60_000) {
    try {
      const token = decryptSecretToken(row.encrypted_access_token);
      return {
        accessToken: token,
        accountEmail: row.account_email,
        rootFolderId: row.root_folder_id,
      };
    } catch {
      // fall through to refresh
    }
  }

  if (!row.encrypted_refresh_token) {
    await upsertGoogleIntegrationRow({
      connection_status: "expired",
      last_error: "Refresh token tidak tersedia. Silakan hubungkan ulang Google Drive.",
    });
    throw new HttpError(401, "Token Google Drive kedaluwarsa. Hubungkan ulang di Admin.");
  }

  const refreshToken = decryptSecretToken(row.encrypted_refresh_token);
  const refreshed = await refreshGoogleAccessToken(refreshToken);

  if (!refreshed.ok) {
    await upsertGoogleIntegrationRow({
      connection_status: refreshed.revoked ? "revoked" : "error",
      last_error: refreshed.error,
    });
    throw new HttpError(
      401,
      refreshed.revoked
        ? "Akses Google Drive telah dicabut (revoked). Silakan hubungkan ulang."
        : `Gagal memperbarui token Google Drive: ${refreshed.error}`
    );
  }

  const expiresAt = new Date(
    Date.now() + Math.max(60, refreshed.data.expires_in - 60) * 1000
  ).toISOString();

  await upsertGoogleIntegrationRow({
    encrypted_access_token: encryptSecretToken(refreshed.data.access_token),
    token_expires_at: expiresAt,
    connection_status: "connected",
    last_error: null,
  });

  return {
    accessToken: refreshed.data.access_token,
    accountEmail: row.account_email,
    rootFolderId: row.root_folder_id,
  };
}

export async function isGoogleDriveActive(): Promise<boolean> {
  try {
    const row = await getGoogleIntegrationRow();
    return Boolean(
      row &&
        row.connection_status === "connected" &&
        row.encrypted_refresh_token
    );
  } catch {
    return false;
  }
}

export async function getStorageOverviewAndStats(filters?: {
  device_id?: string;
  session_id?: string;
  photo_type?: string;
  date?: string;
  job_status?: string;
}) {
  const [integration, archive, jobs] = await Promise.all([
    getGoogleIntegrationRow().catch(() => null),
    queryPhotosArchive({
      device_id: filters?.device_id,
      session_id: filters?.session_id,
      photo_type: filters?.photo_type,
      date: filters?.date,
    }),
    queryUploadJobsWithDetails({
      status: filters?.job_status,
      device_id: filters?.device_id,
    }),
  ]);

  let quota: {
    limitBytes: number | null;
    usageBytes: number;
    usageInDriveBytes: number;
    availableBytes: number | null;
    accountEmail: string | null;
  } | null = null;

  let connectionStatus = integration?.connection_status || "disconnected";
  let lastError = integration?.last_error || null;

  if (integration && integration.connection_status === "connected") {
    try {
      const { accessToken } = await getValidGoogleAccessToken();
      const about = await fetchDriveAboutAndQuota(accessToken);
      const available =
        about.limitBytes !== null
          ? Math.max(0, about.limitBytes - about.usageBytes)
          : null;
      quota = {
        limitBytes: about.limitBytes,
        usageBytes: about.usageBytes,
        usageInDriveBytes: about.usageInDriveBytes,
        availableBytes: available,
        accountEmail: about.accountEmail || integration.account_email,
      };
    } catch (err: any) {
      connectionStatus = "error";
      lastError = err?.message || "Gagal mengambil kuota Drive.";
    }
  }

  return {
    oauth_configured: isGoogleOAuthConfigured(),
    integration: {
      provider: "google_drive",
      connection_status: connectionStatus,
      account_email: quota?.accountEmail || integration?.account_email || null,
      root_folder_id: integration?.root_folder_id || null,
      last_error: lastError,
      updated_at: integration?.updated_at || null,
    },
    quota,
    stats: archive.stats,
    photos: archive.photos,
    upload_jobs: jobs,
  };
}

/**
 * Step 1 of Resumable Upload (called by Mini PC or Browser):
 * Ensures hierarchical folder exists in Google Drive, registers photo & job in Supabase,
 * and returns a short-lived Google Drive Resumable Session URI (never exposing OAuth tokens).
 */
export async function initializeResumableDriveUpload(params: {
  device: DeviceRecord;
  session_id: string;
  photo_id?: string;
  filename: string;
  mime_type: string;
  file_size: number;
  photo_type: "original" | "final" | "thumbnail" | "gif";
  photo_index?: number;
  idempotency_key: string;
  origin?: string;
}): Promise<{
  job_id: string;
  photo_id: string;
  folder_id: string;
  upload_url: string;
  already_completed?: boolean;
  storage_file_id?: string | null;
}> {
  const photoId =
    params.photo_id ||
    `${params.session_id}_${params.photo_type}_${params.photo_index ?? 1}`;

  const { accessToken, rootFolderId } = await getValidGoogleAccessToken();

  const folders = await ensureSessionPhotoFolder({
    accessToken,
    deviceId: params.device.id,
    deviceCode: params.device.device_code,
    sessionId: params.session_id,
    photoType: params.photo_type,
    configuredRootId: rootFolderId,
  });

  await upsertDrivePhotoMetadata({
    id: photoId,
    session_id: params.session_id,
    device_id: params.device.id,
    filename: params.filename,
    original_filename: params.filename,
    storage_folder_id: folders.targetFolderId,
    file_size: params.file_size,
    mime_type: params.mime_type,
    photo_type: params.photo_type,
    photo_index: params.photo_index ?? 1,
    upload_status: "uploading",
  });

  const job = await createOrGetUploadJob({
    photo_id: photoId,
    device_id: params.device.id,
    idempotency_key: params.idempotency_key,
  });

  if (job.upload_status === "completed") {
    return {
      job_id: job.id,
      photo_id: photoId,
      folder_id: folders.targetFolderId,
      upload_url: "",
      already_completed: true,
    };
  }

  const uploadUrl = await createDriveResumableSession(accessToken, {
    filename: params.filename,
    parentFolderId: folders.targetFolderId,
    mimeType: params.mime_type,
    fileSize: params.file_size,
    origin: params.origin,
  });

  await updateUploadJob(job.id, {
    upload_status: "uploading",
    started_at: new Date().toISOString(),
    error_message: null,
  });

  await insertUploadLog({
    upload_job_id: job.id,
    event_type: "SESSION_INITIALIZED",
    message: `Resumable upload session dibuat untuk ${params.filename}`,
    metadata: {
      device_code: params.device.device_code,
      folder_id: folders.targetFolderId,
      photo_type: params.photo_type,
      file_size: params.file_size,
    },
  });

  return {
    job_id: job.id,
    photo_id: photoId,
    folder_id: folders.targetFolderId,
    upload_url: uploadUrl,
    already_completed: false,
  };
}

/**
 * Step 2 of Resumable Upload:
 * Verifies the uploaded file actually exists in Google Drive via Drive API before marking completed.
 */
export async function completeResumableDriveUpload(params: {
  job_id: string;
  drive_file_id: string;
  device_id?: string | null;
  session_id?: string;
  photo_type?: string;
}): Promise<{
  verified: boolean;
  storage_file_id: string;
  file_size: number;
}> {
  const job = await findUploadJobById(params.job_id);
  if (!job) {
    throw new HttpError(404, "Upload job tidak ditemukan.");
  }
  if (params.device_id && job.device_id && job.device_id !== params.device_id) {
    throw new HttpError(403, "Device tidak berhak memverifikasi upload job ini.");
  }

  const { accessToken } = await getValidGoogleAccessToken();
  const meta = await getDriveFileMetadata(accessToken, params.drive_file_id);
  if (!meta || meta.trashed) {
    await updateUploadJob(job.id, {
      upload_status: "failed",
      error_message: "Verifikasi Google Drive gagal: file tidak ditemukan.",
    });
    await insertUploadLog({
      upload_job_id: job.id,
      event_type: "VERIFICATION_FAILED",
      message: `File ID ${params.drive_file_id} tidak ditemukan di Google Drive.`,
    });
    throw new HttpError(400, "Verifikasi file di Google Drive gagal.");
  }

  const verifiedSize = Number(meta.size || 0);
  const nowIso = new Date().toISOString();

  await markPhotoUploadCompleted({
    photo_id: job.photo_id,
    storage_file_id: meta.id,
    storage_folder_id: meta.parents?.[0] || null,
    file_size: verifiedSize,
    session_id: params.session_id,
    photo_type: params.photo_type,
  });

  await updateUploadJob(job.id, {
    upload_status: "completed",
    upload_progress: 100,
    completed_at: nowIso,
    error_message: null,
  });

  await insertUploadLog({
    upload_job_id: job.id,
    event_type: "UPLOAD_VERIFIED",
    message: `Upload diverifikasi di Google Drive (File ID: ${meta.id}, ${verifiedSize} bytes).`,
    metadata: { storage_file_id: meta.id, file_size: verifiedSize },
  });

  return {
    verified: true,
    storage_file_id: meta.id,
    file_size: verifiedSize,
  };
}

export async function reportUploadFailure(params: {
  job_id: string;
  error_message: string;
  upload_progress?: number;
}): Promise<void> {
  const job = await findUploadJobById(params.job_id);
  if (!job) return;

  await updateUploadJob(job.id, {
    upload_status: "failed",
    retry_count: (job.retry_count || 0) + 1,
    upload_progress: params.upload_progress ?? job.upload_progress,
    error_message: params.error_message.slice(0, 500),
  });

  await insertUploadLog({
    upload_job_id: job.id,
    event_type: "UPLOAD_FAILED",
    message: params.error_message.slice(0, 500),
  });
}

export async function markJobPendingRetry(jobId: string): Promise<void> {
  const job = await findUploadJobById(jobId);
  if (!job) throw new HttpError(404, "Upload job tidak ditemukan.");
  await updateUploadJob(job.id, {
    upload_status: "pending",
    error_message: null,
  });
  await insertUploadLog({
    upload_job_id: job.id,
    event_type: "MANUAL_RETRY_REQUESTED",
    message: "Admin menjadwalkan ulang upload job.",
  });
}

export async function streamPrivateDriveFile(
  fileId: string,
  rangeHeader?: string | null
): Promise<Response> {
  const { accessToken } = await getValidGoogleAccessToken();
  return fetchDriveFileStream(accessToken, fileId, rangeHeader);
}
