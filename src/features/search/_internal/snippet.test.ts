import { describe, expect, it } from "vitest";
import { chunkBody, makeSnippet } from "./snippet";

describe("snippets", () => {
  it("drops the header line of a chunk", () => {
    expect(chunkBody("หมวด › เรื่อง\nบรรทัดหนึ่ง\nบรรทัดสอง")).toBe("บรรทัดหนึ่ง\nบรรทัดสอง");
    expect(chunkBody("no header")).toBe("no header");
  });

  it("keeps a short text on one line as it is", () => {
    expect(makeSnippet("หนึ่ง\nสอง")).toBe("หนึ่ง สอง");
  });

  it("cuts a long text at a space near the end and adds an ellipsis", () => {
    const snippet = makeSnippet("word ".repeat(100), 30);
    expect(snippet).toBe("word word word word word word…");
  });

  it("never cuts before a Thai vowel or tone mark", () => {
    const snippet = makeSnippet("กี".repeat(100), 31);
    expect(/\p{M}…$/u.test(snippet) || /[^\p{M}]…$/u.test(snippet)).toBe(true);
    expect(Array.from(snippet.slice(0, -1)).length % 2).toBe(0);
  });
});
