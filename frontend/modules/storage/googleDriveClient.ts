import { env } from "@/shared/config/env";
import { HttpError } from "@/shared/http/response";

export const GOOGLE_DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";

export interface GoogleTokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  scope?: string;
  token_type: string;
}

export interface GoogleDriveQuotaInfo {
  accountEmail: string;
  displayName: string;
  limitBytes: number | null;
  usageBytes: number;
  usageInDriveBytes: number;
  usageInTrashBytes: number;
}

export interface GoogleDriveFileMeta {
  id: string;
  name: string;
  size?: string;
  mimeType?: string;
  parents?: string[];
  trashed?: boolean;
}

export function resolveGoogleRedirectUri(requestOrigin: string): string {
  if (env.googleRedirectUri) return env.googleRedirectUri;
  return `${requestOrigin.replace(/\/$/, "")}/api/storage/google/callback`;
}

export function buildGoogleOAuthUrl(
  state: string,
  redirectUri: string
): string {
  if (!env.googleClientId) {
    throw new HttpError(
      500,
      "GOOGLE_CLIENT_ID belum dikonfigurasi di environment server."
    );
  }
  const params = new URLSearchParams({
    client_id: env.googleClientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: `${GOOGLE_DRIVE_SCOPE} https://www.googleapis.com/auth/userinfo.email`,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function exchangeGoogleAuthCode(
  code: string,
  redirectUri: string
): Promise<GoogleTokenResponse> {
  if (!env.googleClientId || !env.googleClientSecret) {
    throw new HttpError(
      500,
      "GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET belum dikonfigurasi."
    );
  }
  const body = new URLSearchParams({
    code,
    client_id: env.googleClientId,
    client_secret: env.googleClientSecret,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
  });

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  const json = (await res.json()) as Record<string, any>;
  if (!res.ok) {
    throw new HttpError(
      400,
      `Google OAuth token exchange gagal: ${json.error_description || json.error || res.status}`
    );
  }
  return json as GoogleTokenResponse;
}

export async function refreshGoogleAccessToken(
  refreshToken: string
): Promise<{ ok: true; data: GoogleTokenResponse } | { ok: false; revoked: boolean; error: string }> {
  if (!env.googleClientId || !env.googleClientSecret) {
    return {
      ok: false,
      revoked: false,
      error: "Google OAuth credentials belum dikonfigurasi.",
    };
  }
  const body = new URLSearchParams({
    client_id: env.googleClientId,
    client_secret: env.googleClientSecret,
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  });

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  const json = (await res.json()) as Record<string, any>;
  if (!res.ok) {
    const errCode = String(json.error || "");
    const revoked = errCode === "invalid_grant";
    return {
      ok: false,
      revoked,
      error: json.error_description || errCode || `HTTP ${res.status}`,
    };
  }
  return { ok: true, data: json as GoogleTokenResponse };
}

export async function revokeGoogleToken(token: string): Promise<void> {
  if (!token) return;
  await fetch(
    `https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`,
    { method: "POST" }
  ).catch(() => null);
}

export async function fetchDriveAboutAndQuota(
  accessToken: string
): Promise<GoogleDriveQuotaInfo> {
  const res = await fetch(
    "https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName),storageQuota(limit,usage,usageInDrive,usageInDriveTrash)",
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    }
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new HttpError(res.status, `Gagal membaca kuota Google Drive: ${errText}`);
  }
  const data = (await res.json()) as Record<string, any>;
  const quota = data.storageQuota || {};
  const user = data.user || {};

  return {
    accountEmail: String(user.emailAddress || ""),
    displayName: String(user.displayName || ""),
    limitBytes: quota.limit ? Number(quota.limit) : null,
    usageBytes: Number(quota.usage || 0),
    usageInDriveBytes: Number(quota.usageInDrive || 0),
    usageInTrashBytes: Number(quota.usageInDriveTrash || 0),
  };
}

export async function findDriveFolder(
  accessToken: string,
  folderName: string,
  parentFolderId?: string | null
): Promise<string | null> {
  const safeName = folderName.replace(/'/g, "\\'");
  const clauses = [
    `name = '${safeName}'`,
    `mimeType = 'application/vnd.google-apps.folder'`,
    `trashed = false`,
  ];
  if (parentFolderId) {
    clauses.push(`'${parentFolderId}' in parents`);
  } else {
    clauses.push(`'root' in parents`);
  }

  const q = encodeURIComponent(clauses.join(" and "));
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=1`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    }
  );
  if (!res.ok) return null;
  const data = (await res.json()) as { files?: Array<{ id: string; name: string }> };
  return data.files?.[0]?.id || null;
}

export async function createDriveFolder(
  accessToken: string,
  folderName: string,
  parentFolderId?: string | null
): Promise<string> {
  const payload: Record<string, unknown> = {
    name: folderName,
    mimeType: "application/vnd.google-apps.folder",
  };
  if (parentFolderId) {
    payload.parents = [parentFolderId];
  }

  const res = await fetch(
    "https://www.googleapis.com/drive/v3/files?fields=id,name",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new HttpError(
      res.status,
      `Gagal membuat folder '${folderName}' di Google Drive: ${errText}`
    );
  }
  const created = (await res.json()) as { id: string };
  return created.id;
}

export async function createDriveResumableSession(
  accessToken: string,
  params: {
    filename: string;
    parentFolderId: string;
    mimeType: string;
    fileSize?: number;
    origin?: string;
  }
): Promise<string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json; charset=UTF-8",
    "X-Upload-Content-Type": params.mimeType,
  };
  if (params.fileSize && params.fileSize > 0) {
    headers["X-Upload-Content-Length"] = String(params.fileSize);
  }
  if (params.origin) {
    headers["Origin"] = params.origin;
  }

  const res = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,size,mimeType,parents",
    {
      method: "POST",
      headers,
      body: JSON.stringify({
        name: params.filename,
        parents: [params.parentFolderId],
        mimeType: params.mimeType,
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new HttpError(
      res.status,
      `Gagal membuat Google Drive resumable upload session: ${errText}`
    );
  }

  const uploadUrl = res.headers.get("location");
  if (!uploadUrl) {
    throw new HttpError(
      502,
      "Google Drive tidak mengembalikan header Location untuk resumable upload."
    );
  }
  return uploadUrl;
}

export async function getDriveFileMetadata(
  accessToken: string,
  fileId: string
): Promise<GoogleDriveFileMeta | null> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,size,mimeType,parents,trashed`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    }
  );
  if (res.status === 404) return null;
  if (!res.ok) {
    const errText = await res.text();
    throw new HttpError(res.status, `Gagal memverifikasi file Google Drive: ${errText}`);
  }
  return (await res.json()) as GoogleDriveFileMeta;
}

export async function fetchDriveFileStream(
  accessToken: string,
  fileId: string,
  rangeHeader?: string | null
): Promise<Response> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
  };
  if (rangeHeader) {
    headers["Range"] = rangeHeader;
  }
  return fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    { headers, cache: "no-store" }
  );
}
