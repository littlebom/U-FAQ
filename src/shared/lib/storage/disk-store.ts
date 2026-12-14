import { createReadStream } from "node:fs";
import { mkdir, open as openFile, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { isStorageKey, type FileStore, type StoredFile } from "./file-store";

const isMissing = (error: unknown): boolean => (error as NodeJS.ErrnoException | null)?.code === "ENOENT";

/** Files in one flat directory, each named by its storage key. */
export class DiskFileStore implements FileStore {
  constructor(private readonly root: string) {}

  /** The only place a key becomes a path: a key that is not a UUID never reaches the file system. */
  private pathOf(key: string): string {
    if (!isStorageKey(key)) throw new Error("invalid storage key");
    return path.join(this.root, key);
  }

  async put(key: string, data: Uint8Array): Promise<void> {
    const target = this.pathOf(key);
    await mkdir(this.root, { recursive: true, mode: 0o700 });
    const part = `${target}.part`;
    // "wx" refuses an existing file; the rename makes the finished file appear at once, never half written.
    // The open is outside the try: a .part this call did not create belongs to another writer and is never removed.
    const handle = await openFile(part, "wx", 0o600);
    try {
      try {
        await handle.writeFile(data);
      } finally {
        await handle.close();
      }
      if (await stat(target).then(() => true, () => false)) throw new Error("storage key is already taken");
      await rename(part, target);
    } catch (error) {
      await rm(part, { force: true });
      throw error;
    }
  }

  async open(key: string): Promise<StoredFile | null> {
    const target = this.pathOf(key);
    try {
      const { size } = await stat(target);
      return { size, stream: Readable.toWeb(createReadStream(target)) as ReadableStream<Uint8Array> };
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    await rm(this.pathOf(key), { force: true });
  }
}
