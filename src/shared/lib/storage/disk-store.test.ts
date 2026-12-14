import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DiskFileStore } from "./disk-store";
import { isStorageKey, newStorageKey } from "./file-store";

let root: string;
let store: DiskFileStore;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "ufaq-store-"));
  // A directory that does not exist yet: the store makes it on the first write.
  store = new DiskFileStore(path.join(root, "uploads"));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const bytesOf = async (stream: ReadableStream<Uint8Array>) => new Uint8Array(await new Response(stream).arrayBuffer());

describe("storage keys", () => {
  it("makes a new UUID each time", () => {
    const a = newStorageKey();
    expect(isStorageKey(a)).toBe(true);
    expect(newStorageKey()).not.toBe(a);
  });

  it("accepts nothing but a UUID", () => {
    for (const bad of ["", "a.pdf", "../etc/passwd", "0b0f6f0e-0000-4000-8000-000000000001/x", " 0b0f6f0e-0000-4000-8000-000000000001"]) {
      expect(isStorageKey(bad), bad).toBe(false);
    }
  });
});

describe("DiskFileStore", () => {
  it("keeps files private to the app's own user", async () => {
    const key = newStorageKey();
    await store.put(key, new Uint8Array([1]));
    expect((await stat(path.join(root, "uploads", key))).mode & 0o777).toBe(0o600);
    expect((await stat(path.join(root, "uploads"))).mode & 0o777).toBe(0o700);
  });

  it("stores bytes and gives them back with their size", async () => {
    const key = newStorageKey();
    const data = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0, 255]);
    await store.put(key, data);
    const file = await store.open(key);
    expect(file?.size).toBe(7);
    expect(await bytesOf(file!.stream)).toEqual(data);
  });

  it("leaves no temporary file behind", async () => {
    const key = newStorageKey();
    await store.put(key, new Uint8Array([1, 2, 3]));
    expect(await readdir(path.join(root, "uploads"))).toEqual([key]);
  });

  it("answers null for a file that is not there", async () => {
    expect(await store.open(newStorageKey())).toBeNull();
  });

  it("refuses to write a key twice", async () => {
    const key = newStorageKey();
    await store.put(key, new Uint8Array([1]));
    await expect(store.put(key, new Uint8Array([2]))).rejects.toThrow();
    expect(await bytesOf((await store.open(key))!.stream)).toEqual(new Uint8Array([1]));
    expect(await readdir(path.join(root, "uploads"))).toEqual([key]);
  });

  it("never removes a part file that another writer holds", async () => {
    const key = newStorageKey();
    const uploads = path.join(root, "uploads");
    await mkdir(uploads, { recursive: true });
    const part = path.join(uploads, `${key}.part`);
    await writeFile(part, new Uint8Array([9, 8, 7]));
    await expect(store.put(key, new Uint8Array([1]))).rejects.toThrow();
    expect(new Uint8Array(await readFile(part))).toEqual(new Uint8Array([9, 8, 7]));
    await expect(stat(path.join(uploads, key))).rejects.toThrow();
  });

  it("deletes a file, and deleting again is not an error", async () => {
    const key = newStorageKey();
    await store.put(key, new Uint8Array([1]));
    await store.delete(key);
    expect(await store.open(key)).toBeNull();
    await expect(store.delete(key)).resolves.toBeUndefined();
  });

  it("refuses a key that is not a UUID, on every call", async () => {
    await expect(store.put("../outside", new Uint8Array([1]))).rejects.toThrow("storage key");
    await expect(store.open("../outside")).rejects.toThrow("storage key");
    await expect(store.delete("../outside")).rejects.toThrow("storage key");
    expect(await readdir(root)).toEqual([]);
  });
});
