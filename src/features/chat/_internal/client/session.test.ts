import { describe, expect, it } from "vitest";
import { CHAT_DELETED_EVENT, clearStoredChat, forgetDeletedChat, readStoredChat, writeStoredChat } from "./session";

function memory(seed: Record<string, string> = {}): Storage {
  const map = new Map(Object.entries(seed));
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key) => map.get(key) ?? null,
    key: (index) => [...map.keys()][index] ?? null,
    removeItem: (key) => void map.delete(key),
    setItem: (key, value) => void map.set(key, value),
  };
}
const ID = "0b0f6f0e-0000-4000-8000-000000000001";

describe("the tab's conversation (spec 3 §8)", () => {
  it("keeps the id and the token, and forgets them", () => {
    const storage = memory();
    expect(readStoredChat(storage)).toBeNull();
    writeStoredChat({ id: ID, token: "t".repeat(43) }, storage);
    expect(readStoredChat(storage)).toEqual({ id: ID, token: "t".repeat(43) });
    writeStoredChat({ id: ID, token: null }, storage);
    expect(readStoredChat(storage)).toEqual({ id: ID, token: null });
    clearStoredChat(storage);
    expect(readStoredChat(storage)).toBeNull();
  });

  it("reads nothing from a value that is not what it wrote", () => {
    for (const raw of ["", "{", "null", "[]", '{"id":5}', '{"id":"x","token":7}', '{"token":"t"}']) {
      expect(readStoredChat(memory({ "ufaq.chat": raw })), raw).toBeNull();
    }
  });

  it("reads nothing from an empty token", () => {
    expect(readStoredChat(memory({ "ufaq.chat": JSON.stringify({ id: ID, token: "" }) }))).toBeNull();
  });

  it("never throws when the storage refuses", () => {
    const broken = { ...memory(), getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("full"); }, removeItem: () => { throw new Error("denied"); } } as Storage;
    expect(readStoredChat(broken)).toBeNull();
    expect(() => writeStoredChat({ id: ID, token: null }, broken)).not.toThrow();
    expect(() => clearStoredChat(broken)).not.toThrow();
  });
});

describe("a deleted conversation", () => {
  const OTHER = "0b0f6f0e-0000-4000-8000-000000000002";
  const listen = (target: EventTarget) => {
    const heard: unknown[] = [];
    target.addEventListener(CHAT_DELETED_EVENT, (event) => heard.push((event as CustomEvent<{ id: string }>).detail.id));
    return heard;
  };

  it("is forgotten when it is the tab's, and announced, so a thread showing it starts over", () => {
    const storage = memory();
    const target = new EventTarget();
    const heard = listen(target);
    writeStoredChat({ id: ID, token: null }, storage);
    forgetDeletedChat(ID, storage, target);
    expect(readStoredChat(storage)).toBeNull();
    expect(heard).toEqual([ID]);
  });

  it("leaves the tab's conversation alone when another one was deleted, and still announces it", () => {
    const storage = memory();
    const target = new EventTarget();
    const heard = listen(target);
    writeStoredChat({ id: ID, token: null }, storage);
    forgetDeletedChat(OTHER, storage, target);
    expect(readStoredChat(storage)).toEqual({ id: ID, token: null });
    expect(heard).toEqual([OTHER]);
  });
});
