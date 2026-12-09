import { describe, expect, it } from "vitest";
import { sanitizeHtml } from "@/features/articles/_internal/html";
import { fakeProvider } from "@/shared/lib/ai/fake";
import type { AiProvider } from "@/shared/lib/ai/types";
import { translateArticle, TranslationError } from "./translate";

/** A provider whose answer for each call comes from `reply(prompt, callNumber)`. */
function model(reply: (prompt: string, call: number) => string) {
  const calls: Array<{ system: string; prompt: string }> = [];
  const ai: AiProvider = {
    name: "test",
    embeddingModel: "test",
    textModel: "test",
    async embed() {
      throw new Error("not used");
    },
    async generateText(input) {
      calls.push(input);
      return { text: reply(input.prompt, calls.length), inputTokens: 1, outputTokens: 1 };
    },
  };
  return { ai, calls };
}

const isHtml = (prompt: string) => prompt.startsWith("<");

describe("translateArticle", () => {
  it("gives a deterministic draft with the fake provider: [fake] and the Thai text", async () => {
    const draft = await translateArticle(fakeProvider, { title: "ลงทะเบียนเรียน", excerpt: null, content: "<h2>ขั้นตอน</h2><p>เข้าระบบ</p>" }, sanitizeHtml);
    expect(draft).toEqual({ title: "[fake] ลงทะเบียนเรียน", excerpt: null, content: "[fake] <h2>ขั้นตอน</h2><p>เข้าระบบ</p>" });
  });

  it("sends the title, the excerpt and each segment as its own prompt, with the instructions in system", async () => {
    const para = (ch: string) => `<p>${ch.repeat(2500)}</p>`;
    const { ai, calls } = model((prompt) => `[en] ${prompt}`);
    const draft = await translateArticle(ai, { title: "หัวข้อ", excerpt: "คำโปรย", content: para("ก") + para("ข") + para("ค") }, sanitizeHtml);
    expect(calls.map((call) => call.prompt)).toEqual(["หัวข้อ", "คำโปรย", para("ก") + para("ข"), para("ค")]);
    expect(calls.every((call) => call.system.includes("from Thai to English"))).toBe(true);
    expect(draft).toEqual({ title: "[en] หัวข้อ", excerpt: "[en] คำโปรย", content: `[en] ${para("ก")}${para("ข")}[en] ${para("ค")}` });
  });

  it("makes no call for a missing excerpt", async () => {
    const { ai, calls } = model((prompt) => `[en] ${prompt}`);
    const draft = await translateArticle(ai, { title: "หัวข้อ", excerpt: null, content: "<p>ก</p>" }, sanitizeHtml);
    expect(calls).toHaveLength(2);
    expect(draft.excerpt).toBeNull();
  });

  it("removes a code fence and anything the sanitizer does not allow", async () => {
    const { ai } = model((prompt) => (isHtml(prompt) ? '```html\n<p onclick="x()">Hello<script>alert(1)</script> <img src="x"></p>\n```' : "```\n<b>Reset</b> your\npassword\n```"));
    const draft = await translateArticle(ai, { title: "ก", excerpt: null, content: "<p>ข</p>" }, sanitizeHtml);
    expect(draft).toEqual({ title: "Reset your password", excerpt: null, content: "<p>Hello </p>" });
  });

  it("asks once more when the answer changed the block structure, and accepts the second answer", async () => {
    const { ai, calls } = model((prompt, call) => (isHtml(prompt) ? (call === 2 ? "<p>merged</p>" : "<h2>A</h2><p>B</p>") : "Title"));
    const draft = await translateArticle(ai, { title: "ก", excerpt: null, content: "<h2>ข</h2><p>ค</p>" }, sanitizeHtml);
    expect(calls).toHaveLength(3);
    expect(draft.content).toBe("<h2>A</h2><p>B</p>");
  });

  it("accepts a list whose items lost the editor's inner <p>", async () => {
    const { ai, calls } = model((prompt) => (isHtml(prompt) ? "<ul><li>One</li><li>Two</li></ul>" : "Title"));
    const draft = await translateArticle(ai, { title: "ก", excerpt: null, content: "<ul><li><p>หนึ่ง</p></li><li><p>สอง</p></li></ul>" }, sanitizeHtml);
    expect(calls).toHaveLength(2);
    expect(draft.content).toBe("<ul><li>One</li><li>Two</li></ul>");
  });

  it("fails after two unusable answers, without quoting the article in the error", async () => {
    const { ai, calls } = model((prompt) => (isHtml(prompt) ? "<p>merged</p>" : "Title"));
    const run = translateArticle(ai, { title: "ก", excerpt: null, content: "<h2>ความลับ</h2><p>ค</p>" }, sanitizeHtml);
    await expect(run).rejects.toBeInstanceOf(TranslationError);
    await expect(run).rejects.toThrow("segment 1 of 1");
    await expect(run).rejects.not.toThrow("ความลับ");
    expect(calls).toHaveLength(3);
  });

  it("refuses an empty answer, an empty title and a changed link target", async () => {
    const link = '<p><a href="https://chula.ac.th" target="_blank" rel="noopener noreferrer">เว็บ</a></p>';
    await expect(translateArticle(model(() => "   ").ai, { title: "ก", excerpt: null, content: "<p>ข</p>" }, sanitizeHtml)).rejects.toThrow("the title");
    await expect(
      translateArticle(model((prompt) => (isHtml(prompt) ? "<p></p>" : "T")).ai, { title: "ก", excerpt: null, content: "<p>ข</p>" }, sanitizeHtml),
    ).rejects.toBeInstanceOf(TranslationError);
    await expect(
      translateArticle(model((prompt) => (isHtml(prompt) ? '<p><a href="https://evil.example">site</a></p>' : "T")).ai, { title: "ก", excerpt: null, content: link }, sanitizeHtml),
    ).rejects.toBeInstanceOf(TranslationError);

    const kept = await translateArticle(model((prompt) => (isHtml(prompt) ? '<p><a href="https://chula.ac.th">site</a></p>' : "T")).ai, { title: "ก", excerpt: null, content: link }, sanitizeHtml);
    expect(kept.content).toContain('href="https://chula.ac.th"');
    expect(kept.content).toContain('rel="noopener noreferrer"');
    expect(kept.content).toContain(">site</a>");
  });

  it("lets a provider error through", async () => {
    const { ai } = model(() => {
      throw new Error("503 unavailable");
    });
    await expect(translateArticle(ai, { title: "ก", excerpt: null, content: "<p>ข</p>" }, sanitizeHtml)).rejects.toThrow("503 unavailable");
  });
});
