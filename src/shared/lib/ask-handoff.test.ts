import { describe, expect, it } from "vitest";
import { ASK_TITLE_EVENT, putAskTitle, takeAskTitle } from "./ask-handoff";

function memory(): Storage {
  const map = new Map<string, string>();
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

describe("the subject handed from the chatbot to the ask form", () => {
  it("is read once and then gone", () => {
    const storage = memory();
    putAskTitle("  ที่จอดรถอยู่ตรงไหน \n", storage);
    expect(takeAskTitle(storage)).toBe("ที่จอดรถอยู่ตรงไหน");
    expect(takeAskTitle(storage)).toBeNull();
    expect(storage.length).toBe(0);
  });

  it("is cut to 200 characters, on one line", () => {
    const storage = memory();
    putAskTitle(`บรรทัดแรก\nบรรทัดสอง ${"ก".repeat(300)}`, storage);
    const title = takeAskTitle(storage)!;
    expect(Array.from(title)).toHaveLength(200);
    expect(title).not.toContain("\n");
  });

  it("stores nothing for an empty text and never throws without a storage", () => {
    const storage = memory();
    putAskTitle("   ", storage);
    expect(storage.length).toBe(0);
    const broken = { ...memory(), setItem: () => { throw new Error("full"); }, getItem: () => { throw new Error("denied"); } } as Storage;
    expect(() => putAskTitle("ก", broken)).not.toThrow();
    expect(takeAskTitle(broken)).toBeNull();
  });

  it("announces a subject it stored, so an ask form already on the page can take it", () => {
    const storage = memory();
    const target = new EventTarget();
    const seen: Array<string | null> = [];
    target.addEventListener(ASK_TITLE_EVENT, () => seen.push(takeAskTitle(storage)));
    putAskTitle("ที่จอดรถ", storage, target);
    expect(seen).toEqual(["ที่จอดรถ"]);
    expect(storage.length).toBe(0);
  });

  it("announces nothing when nothing was stored", () => {
    const target = new EventTarget();
    let heard = 0;
    target.addEventListener(ASK_TITLE_EVENT, () => heard++);
    putAskTitle("   ", memory(), target);
    putAskTitle("ก", undefined, target);
    expect(heard).toBe(0);
  });
});
