import { describe, expect, it } from "vitest";
import { chunkArticle, contentHash, htmlParagraphs, missingChunks } from "./chunker";

const texts = (html: string, categoryName: string | null = "หมวด") => chunkArticle({ categoryName, title: "เรื่อง", html }).map((c) => c.chunkText);
const bodies = (html: string) => texts(html).map((text) => text.slice(text.indexOf("\n") + 1));
const length = (text: string) => Array.from(text).length;

describe("htmlParagraphs", () => {
  it("gives one line per block or line break, without tags, entities decoded and spaces collapsed", () => {
    expect(
      htmlParagraphs("<p>a <strong>b</strong></p><ul><li>one</li><li>two</li></ul><p>x<br>y</p><p>&lt;tag&gt; &amp; &nbsp;z&#3585;</p>"),
    ).toEqual(["a b", "one", "two", "x", "y", "<tag> & zก"]);
  });
});

describe("chunkArticle", () => {
  it("makes one chunk of content without headings, headed by the category and the title", () => {
    expect(chunkArticle({ categoryName: "การเงิน", title: "ค่าเทอม", html: "<p>จ่ายผ่านธนาคาร</p>" })).toEqual([
      { chunkIndex: 0, chunkText: "การเงิน › ค่าเทอม\nจ่ายผ่านธนาคาร", contentHash: contentHash("การเงิน › ค่าเทอม\nจ่ายผ่านธนาคาร") },
    ]);
  });

  it("flattens whitespace inside the title and category so the header stays on one line", () => {
    const [chunk] = chunkArticle({ categoryName: "หมวด\tหนึ่ง", title: "ก\nข", html: "<p>เนื้อหา</p>" });
    expect(chunk.chunkText).toBe("หมวด หนึ่ง › ก ข\nเนื้อหา");
    expect(chunk.chunkText.split("\n")).toHaveLength(2);
  });

  it("leaves the category out of the header when the article has none", () => {
    expect(texts("<p>x</p>", null)).toEqual(["เรื่อง\nx"]);
  });

  it("splits at h2 and h3, names the heading, keeps the text before the first heading, and keeps h4 as text", () => {
    expect(texts("<p>นำ</p><h2>ขั้นที่ 1</h2><p>ก</p><h3>ย่อย</h3><p>ข</p><h4>รอง</h4><p>ค</p>")).toEqual([
      "หมวด › เรื่อง\nนำ",
      "หมวด › เรื่อง › ขั้นที่ 1\nก",
      "หมวด › เรื่อง › ย่อย\nข\nรอง\nค",
    ]);
  });

  it("drops a heading with nothing under it and numbers the chunks in order", () => {
    const chunks = chunkArticle({ categoryName: null, title: "t", html: "<h2>ว่าง</h2><h2>มี</h2><p>x</p><h2>อีก</h2><p>y</p>" });
    expect(chunks.map((c) => [c.chunkIndex, c.chunkText])).toEqual([
      [0, "t › มี\nx"],
      [1, "t › อีก\ny"],
    ]);
  });

  it("packs the paragraphs of a long section into bodies of at most 2,000 characters without breaking a paragraph", () => {
    const p = (letter: string) => letter.repeat(900);
    expect(bodies(`<p>${p("ก")}</p><p>${p("ข")}</p><p>${p("ค")}</p>`)).toEqual([`${p("ก")}\n${p("ข")}`, p("ค")]);
  });

  it("cuts one paragraph longer than 2,000 characters at a space", () => {
    const paragraph = "word ".repeat(1000).trim();
    const parts = bodies(`<p>${paragraph}</p>`);
    expect(parts.length).toBe(3);
    for (const part of parts) {
      expect(length(part)).toBeLessThanOrEqual(2000);
      expect(part).toBe(part.trim());
    }
    expect(parts.join(" ")).toBe(paragraph);
  });

  it("never cuts between a Thai letter and its vowel or tone mark", () => {
    const parts = bodies(`<p>x${"กี".repeat(1500)}</p>`);
    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) {
      expect(length(part)).toBeLessThanOrEqual(2000);
      expect(/^\p{M}/u.test(part)).toBe(false);
    }
    expect(parts.join("")).toBe(`x${"กี".repeat(1500)}`);
  });

  it("asks to embed only chunks whose hash has no embedding yet, each hash once (spec §11 hash comparison)", () => {
    const [a, b] = chunkArticle({ categoryName: null, title: "t", html: "<h2>a</h2><p>x</p><h2>b</h2><p>y</p>" });
    const twin = { ...a, chunkIndex: 2 };
    expect(missingChunks([a, b, twin], new Set([b.contentHash]))).toEqual([a]);
    expect(missingChunks([a, b], new Set([a.contentHash, b.contentHash]))).toEqual([]);
  });

  it("hashes each chunk text with SHA-256", () => {
    expect(contentHash("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    const [chunk] = chunkArticle({ categoryName: null, title: "t", html: "<p>x</p>" });
    expect(chunk.contentHash).toBe(contentHash(chunk.chunkText));
  });
});
