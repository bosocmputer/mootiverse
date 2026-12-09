import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { repoRoot } from "../env.js";

export const PALM_UPLOADS_DIR = path.join(repoRoot, "apps/api/uploads/palms");
export const MAX_STORED_PALM_IMAGE_BYTES = 600 * 1024; // 600 KB
export const PALM_IMAGE_RETENTION_DAYS = 30;
export const PALM_IMAGE_FILENAME_REGEX = /^[0-9a-f-]{36}-[0-9a-f]{24}\.jpg$/;

export interface SavedPalmImageResult {
  filename: string;
  publicPath: string;
}

export interface PalmStorageStats {
  fileCount: number;
  totalBytes: number;
  retentionDays: number;
}

export interface PalmCleanupResult {
  deletedCount: number;
  freedBytes: number;
  storage: PalmStorageStats;
}

export function isValidPalmImageFilename(filename: string): boolean {
  return PALM_IMAGE_FILENAME_REGEX.test(filename);
}

export function extractPalmImageFilename(filenameOrPath: string): string | null {
  const trimmed = filenameOrPath.trim();
  if (!trimmed) return null;

  let candidate = trimmed;
  const prefixIdx = trimmed.lastIndexOf("/api/palm-images/");
  if (prefixIdx !== -1) {
    candidate = trimmed.slice(prefixIdx + "/api/palm-images/".length);
  }
  const queryIdx = candidate.indexOf("?");
  if (queryIdx !== -1) {
    candidate = candidate.slice(0, queryIdx);
  }

  return isValidPalmImageFilename(candidate) ? candidate : null;
}

function resolveSafePalmFilePath(filename: string): string | null {
  if (!isValidPalmImageFilename(filename)) {
    return null;
  }
  const resolvedBase = path.resolve(PALM_UPLOADS_DIR);
  const resolvedTarget = path.resolve(resolvedBase, filename);
  if (!resolvedTarget.startsWith(`${resolvedBase}${path.sep}`)) {
    return null;
  }
  return resolvedTarget;
}

function isJpegMagicBytes(buf: Buffer): boolean {
  return (
    buf.length >= 3 &&
    buf[0] === 0xff &&
    buf[1] === 0xd8 &&
    buf[2] === 0xff
  );
}

export async function ensurePalmUploadsDir(): Promise<void> {
  await fs.mkdir(PALM_UPLOADS_DIR, { recursive: true });
}

export async function savePalmImageFile(
  sessionId: string,
  jpegBuffer: Buffer
): Promise<SavedPalmImageResult> {
  const cleanSessionId = sessionId.trim().toLowerCase();
  if (!/^[0-9a-f-]{36}$/.test(cleanSessionId)) {
    throw new Error("Invalid session ID for palm image storage.");
  }
  if (!isJpegMagicBytes(jpegBuffer)) {
    throw new Error("Palm image must be a valid JPEG.");
  }
  if (jpegBuffer.length > MAX_STORED_PALM_IMAGE_BYTES) {
    throw new Error(
      `Palm image exceeds ${Math.round(MAX_STORED_PALM_IMAGE_BYTES / 1024)}KB limit.`
    );
  }

  const filename = `${cleanSessionId}-${crypto.randomBytes(12).toString("hex")}.jpg`;
  const targetPath = resolveSafePalmFilePath(filename);
  if (!targetPath) {
    throw new Error("Failed to construct safe palm image path.");
  }

  await ensurePalmUploadsDir();
  await fs.writeFile(targetPath, jpegBuffer);

  return {
    filename,
    publicPath: `/api/palm-images/${filename}`
  };
}

export async function readPalmImageFile(filename: string): Promise<Buffer | null> {
  const targetPath = resolveSafePalmFilePath(filename);
  if (!targetPath) {
    return null;
  }
  try {
    return await fs.readFile(targetPath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === "ENOENT") {
      return null;
    }
    throw err;
  }
}

export async function deletePalmImageFile(
  filenameOrPath: string
): Promise<boolean> {
  const filename = extractPalmImageFilename(filenameOrPath);
  if (!filename) {
    return false;
  }
  const targetPath = resolveSafePalmFilePath(filename);
  if (!targetPath) {
    return false;
  }
  try {
    await fs.unlink(targetPath);
    return true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === "ENOENT") {
      return false;
    }
    throw err;
  }
}

export async function getPalmStorageStats(): Promise<PalmStorageStats> {
  let entries: string[];
  try {
    entries = await fs.readdir(PALM_UPLOADS_DIR);
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === "ENOENT") {
      return {
        fileCount: 0,
        totalBytes: 0,
        retentionDays: PALM_IMAGE_RETENTION_DAYS
      };
    }
    throw err;
  }

  let fileCount = 0;
  let totalBytes = 0;

  for (const name of entries) {
    const filePath = resolveSafePalmFilePath(name);
    if (!filePath) continue;
    try {
      const stat = await fs.stat(filePath);
      if (stat.isFile()) {
        fileCount += 1;
        totalBytes += stat.size;
      }
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") {
        throw err;
      }
    }
  }

  return {
    fileCount,
    totalBytes,
    retentionDays: PALM_IMAGE_RETENTION_DAYS
  };
}

export async function cleanupExpiredPalmImages(
  maxAgeDays = PALM_IMAGE_RETENTION_DAYS
): Promise<PalmCleanupResult> {
  let entries: string[];
  try {
    entries = await fs.readdir(PALM_UPLOADS_DIR);
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === "ENOENT") {
      return {
        deletedCount: 0,
        freedBytes: 0,
        storage: {
          fileCount: 0,
          totalBytes: 0,
          retentionDays: PALM_IMAGE_RETENTION_DAYS
        }
      };
    }
    throw err;
  }

  const cutoffMs = Date.now() - Math.max(0, maxAgeDays) * 24 * 60 * 60 * 1000;
  let deletedCount = 0;
  let freedBytes = 0;

  for (const name of entries) {
    const filePath = resolveSafePalmFilePath(name);
    if (!filePath) continue;
    try {
      const stat = await fs.stat(filePath);
      if (stat.isFile() && stat.mtimeMs < cutoffMs) {
        await fs.unlink(filePath);
        deletedCount += 1;
        freedBytes += stat.size;
      }
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") {
        throw err;
      }
    }
  }

  const storage = await getPalmStorageStats();
  return {
    deletedCount,
    freedBytes,
    storage
  };
}
