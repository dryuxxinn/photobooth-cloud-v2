import crypto from "crypto";
import { HttpError } from "@/shared/http/response";
import { removeMediaObjects, uploadDataUrl } from "@/shared/supabase/storage";
import {
  abortAllActiveSessions,
  deleteLastPhoto,
  findActiveSession,
  findSessionById,
  getOperatorConfigFromDb,
  insertPhoto,
  insertPrintJob,
  listPrintJobsFromDb,
  listRecentSessions,
  saveOperatorConfigToDb,
  updateSessionFields,
  upsertSession,
} from "./repository";
import {
  BoothOperatorConfig,
  PhotoItem,
  PrintJobRecord,
  SessionDetail,
  SessionState,
} from "@/types/photobooth";

export async function getCurrentSessionState(): Promise<{
  active: boolean;
  state: SessionState;
  session: SessionDetail | null;
}> {
  const active = await findActiveSession();
  if (!active) {
    return { active: false, state: "IDLE", session: null };
  }
  return {
    active: true,
    state: active.status,
    session: active,
  };
}

export async function startNewSession(payload: {
  customer_name?: string;
  photos_required?: number;
  template_id?: string;
  frame_color?: string;
  filter_name?: string;
  ar_preset_id?: string;
  payment_amount?: number;
  payment_method?: string;
  payment_status?: string;
  payment_ref?: string | null;
  force?: boolean;
}): Promise<SessionDetail> {
  const existing = await findActiveSession();
  if (existing) {
    if (payload.force) {
      await abortAllActiveSessions();
    } else {
      throw new HttpError(
        409,
        `Cannot start a new session while session ${existing.session_id} is ${existing.status}`
      );
    }
  }

  const sessionId = `sess_${crypto.randomBytes(4).toString("hex")}`;
  const galleryAccessToken = crypto.randomBytes(24).toString("base64url");
  const nowIso = new Date().toISOString();

  await upsertSession({
    id: sessionId,
    customer_name: payload.customer_name || null,
    status: "STARTED",
    photos_required: payload.photos_required || 3,
    template_id: payload.template_id || "retro_strip_4",
    frame_color: payload.frame_color || "pink",
    filter_name: payload.filter_name || "original",
    sticker_id: "sweet_bows",
    ar_preset_id: payload.ar_preset_id || null,
    selected_photo_ids: [],
    gallery_access_token: galleryAccessToken,
    started_at: nowIso,
    payment_amount: Number(payload.payment_amount || 0),
    payment_method: payload.payment_method || "QRIS",
    payment_status: payload.payment_status || "PAID",
    payment_ref: payload.payment_ref || null,
  });

  const created = await findSessionById(sessionId);
  if (!created) {
    throw new HttpError(500, "Sesi gagal dibuat di database.");
  }
  return created;
}

export async function captureSessionPhoto(
  sessionId: string,
  imageDataUrl?: string | null
): Promise<PhotoItem> {
  const session = await findSessionById(sessionId);
  if (!session) {
    throw new HttpError(404, `Sesi '${sessionId}' tidak ditemukan.`);
  }
  if (!imageDataUrl) {
    throw new HttpError(
      400,
      "Data gambar (image_data) wajib dikirim dari kamera browser atau hardware agent pada mode serverless."
    );
  }

  const nextIndex = session.photos_taken + 1;
  const filename = `${sessionId}_${nextIndex}.jpg`;
  const storagePath = `captures/${sessionId}/${filename}`;
  const uploaded = await uploadDataUrl(storagePath, imageDataUrl, "image/jpeg");
  const nowIso = new Date().toISOString();

  await insertPhoto({
    id: `${sessionId}_photo_${nextIndex}`,
    session_id: sessionId,
    filename,
    original_path: uploaded.path,
    original_url: uploaded.publicUrl,
    processed_path: null,
    thumbnail_path: uploaded.path,
    thumbnail_url: uploaded.publicUrl,
    preview_url: uploaded.publicUrl,
    photo_index: nextIndex,
    created_at: nowIso,
  });

  const nextStatus: SessionState =
    nextIndex >= session.photos_required ? "PREVIEW" : "CAPTURING";
  await updateSessionFields(sessionId, { status: nextStatus });

  return {
    id: `photo_${nextIndex}`,
    photo_id: `${sessionId}_photo_${nextIndex}`,
    filename,
    original_path: uploaded.path,
    thumbnail_path: uploaded.path,
    original_url: uploaded.publicUrl,
    thumbnail_url: uploaded.publicUrl,
    preview_url: uploaded.publicUrl,
    created_at: nowIso,
    index: nextIndex,
  };
}

export async function retakeSessionLastPhoto(
  sessionId: string
): Promise<SessionDetail> {
  const session = await findSessionById(sessionId);
  if (!session) {
    throw new HttpError(404, `Sesi '${sessionId}' tidak ditemukan.`);
  }
  const removed = await deleteLastPhoto(sessionId);
  if (removed?.original_path) {
    await removeMediaObjects([removed.original_path]).catch(() => null);
  }
  await updateSessionFields(sessionId, { status: "CAPTURING" });

  const updated = await findSessionById(sessionId);
  if (!updated) throw new HttpError(404, "Sesi tidak ditemukan.");
  return updated;
}

export async function saveProcessedSessionMedia(payload: {
  session_id: string;
  filter_name?: string;
  template_id?: string;
  frame_color?: string;
  sticker_id?: string;
  ar_preset_id?: string;
  selected_photo_ids?: string[];
  processed_image_data?: string | null;
  gif_data?: string | null;
}): Promise<SessionDetail> {
  const session = await findSessionById(payload.session_id);
  if (!session) {
    throw new HttpError(404, `Sesi '${payload.session_id}' tidak ditemukan.`);
  }

  let processedPath = session.processed_image_path || null;
  let processedUrl = session.processed_image_url || null;
  let gifPath = session.gif_path || null;
  let gifUrl = session.gif_url || null;

  if (payload.processed_image_data) {
    const up = await uploadDataUrl(
      `processed/${payload.session_id}/strip_${Date.now()}.jpg`,
      payload.processed_image_data,
      "image/jpeg"
    );
    processedPath = up.path;
    processedUrl = up.publicUrl;
  } else if (!processedUrl && session.photos.length > 0) {
    processedPath = session.photos[0].original_path;
    processedUrl = session.photos[0].original_url || null;
  }

  if (payload.gif_data) {
    const upGif = await uploadDataUrl(
      `processed/${payload.session_id}/gif_${Date.now()}.gif`,
      payload.gif_data,
      "image/gif"
    );
    gifPath = upGif.path;
    gifUrl = upGif.publicUrl;
  }

  await updateSessionFields(payload.session_id, {
    status: "PREVIEW",
    template_id: payload.template_id ?? session.template_id ?? "retro_strip_4",
    frame_color: payload.frame_color ?? session.frame_color ?? "pink",
    filter_name: payload.filter_name ?? session.filter_name ?? "original",
    sticker_id: payload.sticker_id ?? session.sticker_id ?? "sweet_bows",
    ar_preset_id: payload.ar_preset_id ?? session.ar_preset_id ?? null,
    selected_photo_ids:
      payload.selected_photo_ids ?? session.selected_photo_ids ?? [],
    processed_path: processedPath,
    processed_url: processedUrl,
    gif_path: gifPath,
    gif_url: gifUrl,
  });

  const updated = await findSessionById(payload.session_id);
  if (!updated) throw new HttpError(404, "Sesi tidak ditemukan.");
  return updated;
}

export async function recordPrintAndCompleteSession(
  sessionId: string,
  copies = 1,
  printerName = "Web Direct Print"
): Promise<{
  success: true;
  message: string;
  print_job: PrintJobRecord;
  session: SessionDetail;
}> {
  const session = await findSessionById(sessionId);
  if (!session) {
    throw new HttpError(404, `Sesi '${sessionId}' tidak ditemukan.`);
  }

  const nowIso = new Date().toISOString();
  const job: PrintJobRecord = {
    id: `job_${crypto.randomBytes(4).toString("hex")}`,
    session_id: sessionId,
    photo_id: null,
    file_path: session.processed_image_url || session.processed_image_path || "",
    copies: Math.max(1, copies),
    status: "COMPLETED",
    printer_name: printerName,
    error_message: null,
    created_at: nowIso,
    completed_at: nowIso,
  };

  await insertPrintJob(job);
  await updateSessionFields(sessionId, {
    status: "COMPLETED",
    completed_at: nowIso,
  });

  const updated = (await findSessionById(sessionId)) || session;
  return {
    success: true,
    message: `Berhasil mencatat cetak ${copies} lembar untuk sesi ${sessionId}.`,
    print_job: job,
    session: updated,
  };
}

export async function completeSessionById(sessionId: string): Promise<{
  message: string;
  session: SessionDetail;
}> {
  const session = await findSessionById(sessionId);
  if (!session) {
    throw new HttpError(404, `Sesi '${sessionId}' tidak ditemukan.`);
  }
  const nowIso = new Date().toISOString();
  await updateSessionFields(sessionId, {
    status: "COMPLETED",
    completed_at: nowIso,
  });
  const updated = (await findSessionById(sessionId)) || session;
  return { message: "Sesi selesai disimpan.", session: updated };
}

export async function abortSessionById(
  sessionId: string
): Promise<{ message: string }> {
  await updateSessionFields(sessionId, {
    status: "ABORTED",
    completed_at: new Date().toISOString(),
  });
  return { message: `Sesi ${sessionId} dibatalkan.` };
}

export async function resetSystemSessions(): Promise<{ message: string }> {
  await abortAllActiveSessions();
  return { message: "Seluruh sesi aktif telah direset ke IDLE." };
}

export async function syncCloudShareUrl(
  sessionId: string,
  publicBaseUrl?: string
): Promise<{
  success: true;
  session_id: string;
  cloud_share_url: string;
}> {
  const session = await findSessionById(sessionId);
  const tokenQuery = session?.gallery_access_token
    ? `?t=${encodeURIComponent(session.gallery_access_token)}`
    : "";
  const base = (publicBaseUrl || "").replace(/\/$/, "");
  const shareUrl = base
    ? `${base}/share/${sessionId}${tokenQuery}`
    : `/share/${sessionId}${tokenQuery}`;
  await updateSessionFields(sessionId, { cloud_share_url: shareUrl });
  return {
    success: true,
    session_id: sessionId,
    cloud_share_url: shareUrl,
  };
}

export {
  findSessionById,
  listRecentSessions,
  getOperatorConfigFromDb,
  saveOperatorConfigToDb,
  listPrintJobsFromDb,
  insertPrintJob,
};
export type { BoothOperatorConfig };
