import { env } from "@/shared/config/env";
import { createDriveFolder, findDriveFolder } from "./googleDriveClient";
import { findCachedFolderByKey, saveCachedFolder } from "./repository";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

// In-memory lock per folderKey to prevent parallel duplicate folder creation inside the same request burst
const inflightFolderLocks = new Map<string, Promise<string>>();

async function ensureSingleFolder(params: {
  accessToken: string;
  deviceId: string | null;
  folderType: string;
  folderKey: string;
  folderName: string;
  parentDriveFolderId: string | null;
}): Promise<string> {
  // 1. Check Supabase cache first (use Folder ID as primary reference)
  const cached = await findCachedFolderByKey(params.folderKey);
  if (cached?.google_drive_folder_id) {
    return cached.google_drive_folder_id;
  }

  // 2. Deduplicate concurrent calls
  const existingPromise = inflightFolderLocks.get(params.folderKey);
  if (existingPromise) {
    return existingPromise;
  }

  const work = (async () => {
    // Double-check DB after acquiring lock
    const recheck = await findCachedFolderByKey(params.folderKey);
    if (recheck?.google_drive_folder_id) {
      return recheck.google_drive_folder_id;
    }

    // 3. Search on Google Drive before creating to prevent duplicate folders
    let driveFolderId = await findDriveFolder(
      params.accessToken,
      params.folderName,
      params.parentDriveFolderId
    );
    if (!driveFolderId) {
      driveFolderId = await createDriveFolder(
        params.accessToken,
        params.folderName,
        params.parentDriveFolderId
      );
    }

    await saveCachedFolder({
      device_id: params.deviceId,
      folder_type: params.folderType,
      folder_key: params.folderKey,
      folder_name: params.folderName,
      google_drive_folder_id: driveFolderId,
      parent_folder_id: params.parentDriveFolderId,
    });

    return driveFolderId;
  })();

  inflightFolderLocks.set(params.folderKey, work);
  try {
    return await work;
  } finally {
    inflightFolderLocks.delete(params.folderKey);
  }
}

/**
 * Ensures the full hierarchical Google Drive folder tree exists and returns the target folder ID:
 * SweetStudio/
 *   ├── Photobooth/
 *   │   └── Device-001/2026/11-November/30-November/SESSION-XXX/{original|final|thumbnail}
 *   └── System-Backup/
 */
export async function ensureSessionPhotoFolder(params: {
  accessToken: string;
  deviceId: string | null;
  deviceCode: string;
  sessionId: string;
  photoType: "original" | "final" | "thumbnail" | "gif";
  date?: Date;
  configuredRootId?: string | null;
}): Promise<{
  targetFolderId: string;
  sessionFolderId: string;
  rootFolderId: string;
}> {
  const now = params.date || new Date();
  const yearStr = String(now.getUTCFullYear());
  const monthIdx = now.getUTCMonth();
  const monthStr = `${String(monthIdx + 1).padStart(2, "0")}-${MONTH_NAMES[monthIdx]}`;
  const dayStr = `${String(now.getUTCDate()).padStart(2, "0")}-${MONTH_NAMES[monthIdx]}`;

  // Root folder: use explicit GOOGLE_DRIVE_ROOT_FOLDER_ID if provided, otherwise create/reuse 'SweetStudio'
  let rootFolderId =
    params.configuredRootId || env.googleDriveRootFolderId || "";
  if (!rootFolderId) {
    rootFolderId = await ensureSingleFolder({
      accessToken: params.accessToken,
      deviceId: null,
      folderType: "root",
      folderKey: "root:SweetStudio",
      folderName: "SweetStudio",
      parentDriveFolderId: null,
    });
  }

  // Ensure System-Backup sibling folder exists once under root
  await ensureSingleFolder({
    accessToken: params.accessToken,
    deviceId: null,
    folderType: "system_backup",
    folderKey: `root:${rootFolderId}/System-Backup`,
    folderName: "System-Backup",
    parentDriveFolderId: rootFolderId,
  });

  const photoboothId = await ensureSingleFolder({
    accessToken: params.accessToken,
    deviceId: null,
    folderType: "photobooth",
    folderKey: `root:${rootFolderId}/Photobooth`,
    folderName: "Photobooth",
    parentDriveFolderId: rootFolderId,
  });

  const deviceFolderId = await ensureSingleFolder({
    accessToken: params.accessToken,
    deviceId: params.deviceId,
    folderType: "device",
    folderKey: `device:${params.deviceCode}`,
    folderName: params.deviceCode,
    parentDriveFolderId: photoboothId,
  });

  const yearFolderId = await ensureSingleFolder({
    accessToken: params.accessToken,
    deviceId: params.deviceId,
    folderType: "year",
    folderKey: `device:${params.deviceCode}/${yearStr}`,
    folderName: yearStr,
    parentDriveFolderId: deviceFolderId,
  });

  const monthFolderId = await ensureSingleFolder({
    accessToken: params.accessToken,
    deviceId: params.deviceId,
    folderType: "month",
    folderKey: `device:${params.deviceCode}/${yearStr}/${monthStr}`,
    folderName: monthStr,
    parentDriveFolderId: yearFolderId,
  });

  const dayFolderId = await ensureSingleFolder({
    accessToken: params.accessToken,
    deviceId: params.deviceId,
    folderType: "day",
    folderKey: `device:${params.deviceCode}/${yearStr}/${monthStr}/${dayStr}`,
    folderName: dayStr,
    parentDriveFolderId: monthFolderId,
  });

  const sessionFolderName = params.sessionId;
  const sessionFolderId = await ensureSingleFolder({
    accessToken: params.accessToken,
    deviceId: params.deviceId,
    folderType: "session",
    folderKey: `device:${params.deviceCode}/${yearStr}/${monthStr}/${dayStr}/${sessionFolderName}`,
    folderName: sessionFolderName,
    parentDriveFolderId: dayFolderId,
  });

  const subFolderName =
    params.photoType === "gif" ? "final" : params.photoType;
  const targetFolderId = await ensureSingleFolder({
    accessToken: params.accessToken,
    deviceId: params.deviceId,
    folderType: subFolderName,
    folderKey: `device:${params.deviceCode}/${yearStr}/${monthStr}/${dayStr}/${sessionFolderName}/${subFolderName}`,
    folderName: subFolderName,
    parentDriveFolderId: sessionFolderId,
  });

  return {
    targetFolderId,
    sessionFolderId,
    rootFolderId,
  };
}
