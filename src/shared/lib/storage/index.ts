import "server-only";
import path from "node:path";
import { DiskFileStore } from "./disk-store";
import type { FileStore } from "./file-store";

export { DiskFileStore } from "./disk-store";
export { isStorageKey, newStorageKey, type FileStore, type StoredFile } from "./file-store";

/** Development default; .gitignore covers it. Production sets UPLOAD_DIR to a directory that survives a deploy. */
export const DEFAULT_UPLOAD_DIR = ".local-services/uploads";

let store: FileStore | undefined;

/** The file store of this process, rooted at UPLOAD_DIR. */
export function getFileStore(): FileStore {
  store ??= new DiskFileStore(path.resolve(process.env.UPLOAD_DIR || DEFAULT_UPLOAD_DIR));
  return store;
}
