import { AppError } from "@/shared/lib/utils/errors";
import { FILE_NAME_MAX, MAX_FILE_BYTES, MAX_FILES } from "./constants";

export interface AttachmentType {
  mime: "image/jpeg" | "image/png" | "image/webp" | "application/pdf";
  ext: "jpg" | "png" | "webp" | "pdf";
}

const at = (bytes: Uint8Array, offset: number, signature: readonly number[]) => signature.every((value, index) => bytes[offset + index] === value);

/**
 * The type of an upload, read from its first bytes (spec 2 §9). The sender's file name and declared type are never
 * believed. Anything that is not one of the four is refused: null.
 */
export function detectAttachmentType(bytes: Uint8Array): AttachmentType | null {
  if (at(bytes, 0, [0xff, 0xd8, 0xff])) return { mime: "image/jpeg", ext: "jpg" };
  if (at(bytes, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { mime: "image/png", ext: "png" };
  if (at(bytes, 0, [0x52, 0x49, 0x46, 0x46]) && at(bytes, 8, [0x57, 0x45, 0x42, 0x50])) return { mime: "image/webp", ext: "webp" };
  if (at(bytes, 0, [0x25, 0x50, 0x44, 0x46, 0x2d])) return { mime: "application/pdf", ext: "pdf" };
  return null;
}

/**
 * The name shown for a download: the sender's own name without folders, control characters (C0, C1 and the bidi
 * controls that can disguise an extension) and characters a file system refuses, with the extension of the detected type, at most 150 characters. Never used as a path: files are
 * stored under a key the server makes.
 */
export function safeFileName(original: string, ext: string): string {
  const last = original.split(/[\\/]/).pop() ?? "";
  const cleaned = last
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069<>:"|?*]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "");
  const stem = cleaned.replace(/\.[^.]*$/, "").trim() || "file";
  const room = FILE_NAME_MAX - ext.length - 1;
  return `${Array.from(stem).slice(0, room).join("")}.${ext}`;
}

export interface CheckedUpload {
  fileName: string;
  mimeType: string;
  size: number;
  bytes: Uint8Array;
}

/** Every file of one question, or none: one bad file refuses the whole request with 422 (spec 2 §9). */
export function checkUploads(files: ReadonlyArray<{ name: string; bytes: Uint8Array }>): CheckedUpload[] {
  if (files.length > MAX_FILES) throw new AppError("TOO_MANY_FILES", "แนบไฟล์ได้ไม่เกิน 3 ไฟล์", 422);
  return files.map((file) => {
    if (file.bytes.length > MAX_FILE_BYTES) throw new AppError("FILE_TOO_LARGE", "ไฟล์แนบต้องไม่เกิน 5 MB ต่อไฟล์", 422);
    const type = detectAttachmentType(file.bytes);
    if (!type) throw new AppError("FILE_TYPE", "แนบได้เฉพาะไฟล์ JPEG, PNG, WebP และ PDF", 422);
    return { fileName: safeFileName(file.name, type.ext), mimeType: type.mime, size: file.bytes.length, bytes: file.bytes };
  });
}
