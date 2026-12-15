import { describe, expect, it, vi } from "vitest";
import { fakeProvider } from "./fake";
import { metered, type AiUsageEntry } from "./metered";

describe("metered", () => {
  it("records generated text under the feature the caller names", async () => {
    const record = vi.fn(async () => {});
    await metered(fakeProvider, record).generateText({ system: "s", prompt: "p", feature: "CHAT" });
    expect(record).toHaveBeenCalledWith({ feature: "CHAT", model: "fake-text", inputTokens: 2, outputTokens: 8 });
  });

  it("records one entry per embed call by kind, and none for an empty list", async () => {
    const entries: AiUsageEntry[] = [];
    const ai = metered(fakeProvider, async (entry) => void entries.push(entry));
    await ai.embed(["ก", "ข"], "document");
    await ai.embed(["ค"], "query");
    expect(await ai.embed([], "query")).toEqual([]);
    expect(entries).toEqual([
      { feature: "EMBED_DOCUMENT", model: "fake-embedding", inputTokens: 0, outputTokens: 0 },
      { feature: "EMBED_QUERY", model: "fake-embedding", inputTokens: 0, outputTokens: 0 },
    ]);
  });

  it("records the tokens of generated text as TRANSLATE", async () => {
    const record = vi.fn(async () => {});
    await metered(fakeProvider, record).generateText({ system: "s", prompt: "p" });
    expect(record).toHaveBeenCalledWith({ feature: "TRANSLATE", model: "fake-text", inputTokens: 2, outputTokens: 8 });
  });

  it("records nothing for a failed call, and a failed record does not fail the call", async () => {
    const record = vi.fn(async () => {
      throw new Error("db down");
    });
    const failing = { ...fakeProvider, embed: async () => Promise.reject(new Error("quota")) };
    await expect(metered(failing, record).embed(["x"], "query")).rejects.toThrow("quota");
    expect(record).not.toHaveBeenCalled();
    await expect(metered(fakeProvider, record).embed(["x"], "query")).resolves.toHaveLength(1);
  });
});
