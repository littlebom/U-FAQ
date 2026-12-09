import { describe, expect, it } from "vitest";
import { FAKE_FAIL_MARK, fakeEmbedding, fakeProvider } from "./fake";
import { dot } from "./vector";

describe("fake provider", () => {
  it("gives the same unit vector of 768 numbers for the same text", () => {
    const a = fakeEmbedding("วิธีรีเซ็ตรหัสผ่าน");
    expect(a).toHaveLength(768);
    expect(dot(a, a)).toBeCloseTo(1);
    expect(fakeEmbedding("วิธีรีเซ็ตรหัสผ่าน")).toEqual(a);
  });

  it("points texts that share wording closer together than unrelated ones", () => {
    const query = fakeEmbedding("รีเซ็ตรหัสผ่าน");
    expect(dot(query, fakeEmbedding("วิธีรีเซ็ตรหัสผ่านบัญชี"))).toBeGreaterThan(dot(query, fakeEmbedding("ตารางเวลาเปิดห้องสมุด")));
  });

  it("handles empty text and one character", () => {
    expect(dot(fakeEmbedding(""), fakeEmbedding(""))).toBeCloseTo(1);
    expect(dot(fakeEmbedding("ก"), fakeEmbedding("ก"))).toBeCloseTo(1);
  });

  it("embeds a list in order and generates text without the network", async () => {
    const vectors = await fakeProvider.embed(["หนึ่ง", "สอง"], "document");
    expect(vectors).toEqual([fakeEmbedding("หนึ่ง"), fakeEmbedding("สอง")]);
    expect(await fakeProvider.generateText({ system: "s", prompt: "สวัสดี" })).toEqual({
      text: "[fake] สวัสดี",
      inputTokens: 7,
      outputTokens: 13,
    });
  });

  it("fails like a model outage when the prompt carries the fail mark", async () => {
    expect(FAKE_FAIL_MARK).toBe("[[fail]]");
    await expect(fakeProvider.generateText({ system: "s", prompt: `หัวข้อ ${FAKE_FAIL_MARK}` })).rejects.toThrow("asked to fail");
  });
});
