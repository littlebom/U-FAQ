import { randomUUID } from "node:crypto";

export interface StoredFile {
  size: number;
  stream: ReadableStream<Uint8Array>;
}

/**
 * Where uploaded files live (spec 2 §9). Callers never see a path: they hold a storage key, which the store made and
 * the database remembers. A second implementation (object storage) can replace the disk without touching a caller.
 */
export interface FileStore {
  /** Writes a new file. Rejects when the key is already taken. */
  put(key: string, data: Uint8Array): Promise<void>;
  /** The file, or null when there is none under this key. */
  open(key: string): Promise<StoredFile | null>;
  /** Removes the file. Not an error when it is already gone. */
  delete(key: string): Promise<void>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A key for a new file. Never built from anything a sender gave: not a name, not an extension. */
export function newStorageKey(): string {
  return randomUUID();
}

export function isStorageKey(key: string): boolean {
  return UUID.test(key);
}
