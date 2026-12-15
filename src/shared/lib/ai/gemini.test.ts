import { beforeEach, describe, expect, it, vi } from "vitest";

const sdk = vi.hoisted(() => ({ embedContent: vi.fn(), generateContent: vi.fn(), keys: [] as unknown[] }));
vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    models = { embedContent: sdk.embedContent, generateContent: sdk.generateContent };
    constructor(options: unknown) {
      sdk.keys.push(options);
    }
  },
}));

import { logger } from "@/shared/lib/infra/logger";
import { AiAnswerError } from "./errors";
import { createGeminiProvider, EMBEDDING_MODEL, isRetryable, TEXT_TIMEOUT_MS } from "./gemini";

/** 768 numbers: 3 and 4 at two positions, zero elsewhere (length 5 before normalizing). */
const raw = (first: number, second: number) => Array.from({ length: 768 }, (_, i) => (i === first ? 3 : i === second ? 4 : 0));
const provider = () => createGeminiProvider({ apiKey: "test-key", textModel: "gemini-test", sleep: async () => {} });

beforeEach(() => {
  sdk.embedContent.mockReset();
  sdk.generateContent.mockReset();
  sdk.keys.length = 0;
});

describe("gemini embed", () => {
  it("asks for 768 dimensions with the task type of the kind, and scales each vector to length 1", async () => {
    sdk.embedContent.mockResolvedValue({ embeddings: [{ values: raw(0, 1) }] });
    const p = provider();
    const [vector] = await p.embed(["ข้อความ"], "document");
    expect(vector[0]).toBeCloseTo(0.6);
    expect(vector[1]).toBeCloseTo(0.8);
    expect(sdk.keys).toEqual([{ apiKey: "test-key" }]);
    expect(sdk.embedContent).toHaveBeenCalledWith({
      model: EMBEDDING_MODEL,
      contents: "ข้อความ",
      config: { outputDimensionality: 768, taskType: "RETRIEVAL_DOCUMENT" },
    });
    await p.embed(["คำค้น"], "query");
    expect(sdk.embedContent.mock.calls[1][0].config.taskType).toBe("RETRIEVAL_QUERY");
  });

  it("returns the vectors in the order of the texts", async () => {
    sdk.embedContent.mockImplementation(async ({ contents }: { contents: string }) => ({
      embeddings: [{ values: contents === "a" ? raw(0, 1) : raw(2, 3) }],
    }));
    const [a, b] = await provider().embed(["a", "b"], "document");
    expect(a[0]).toBeCloseTo(0.6);
    expect(b[2]).toBeCloseTo(0.6);
  });

  it("retries a 429 and then succeeds", async () => {
    sdk.embedContent.mockRejectedValueOnce(new Error("429 RESOURCE_EXHAUSTED")).mockResolvedValue({ embeddings: [{ values: raw(0, 1) }] });
    await expect(provider().embed(["x"], "query")).resolves.toHaveLength(1);
    expect(sdk.embedContent).toHaveBeenCalledTimes(2);
  });

  it("logs a retry with the error's name and status or code, never its message (the text embedded may be a visitor's)", async () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    try {
      const quota = Object.assign(new Error("429 RESOURCE_EXHAUSTED for 'ลงทะเบียนเรียนอย่างไร'"), { name: "ApiError", status: 429 });
      const busy = Object.assign(new Error("503 UNAVAILABLE ลงทะเบียน"), { code: "UNAVAILABLE" });
      sdk.embedContent.mockRejectedValueOnce(quota).mockRejectedValueOnce(busy).mockResolvedValue({ embeddings: [{ values: raw(0, 1) }] });
      await provider().embed(["ลงทะเบียนเรียนอย่างไร"], "query");
      expect(warn).toHaveBeenCalledTimes(2);
      expect(warn.mock.calls[0]).toEqual(["embedding failed, retrying", { component: "ai", attempt: 1, waitMs: 500, err: "ApiError", status: 429 }]);
      expect(warn.mock.calls[1]).toEqual(["embedding failed, retrying", { component: "ai", attempt: 2, waitMs: 1000, err: "Error", code: "UNAVAILABLE" }]);
      expect(JSON.stringify(warn.mock.calls)).not.toContain("ลงทะเบียน");
    } finally {
      warn.mockRestore();
    }
  });

  it("does not retry a 400, and says how many texts failed", async () => {
    sdk.embedContent.mockRejectedValue(new Error("400 INVALID_ARGUMENT"));
    await expect(provider().embed(["x", "y"], "document")).rejects.toThrow(/2 of 2 texts: 400 INVALID_ARGUMENT/);
    expect(sdk.embedContent).toHaveBeenCalledTimes(2);
  });

  it("refuses an answer with the wrong number of dimensions", async () => {
    sdk.embedContent.mockResolvedValue({ embeddings: [{ values: [1, 2, 3] }] });
    await expect(provider().embed(["x"], "document")).rejects.toThrow(/3 dimensions, expected 768/);
  });
});

describe("gemini generateText", () => {
  it("asks for JSON and uses the caller's time limit when told to", async () => {
    sdk.generateContent.mockResolvedValue({ text: '{"answerable":false}', usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 4 } });
    await provider().generateText({ system: "answer", prompt: "คำถาม", json: true, timeoutMs: 25_000, feature: "CHAT" });
    expect(sdk.generateContent).toHaveBeenLastCalledWith({
      model: "gemini-test",
      contents: "คำถาม",
      config: { systemInstruction: "answer", httpOptions: { timeout: 25_000 }, responseMimeType: "application/json" },
    });
  });

  it("sends the system instruction to the text model with a 60 s time limit, and returns the trimmed text with its token counts", async () => {
    sdk.generateContent.mockResolvedValue({ text: "  Hello  ", usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 3 } });
    expect(await provider().generateText({ system: "translate", prompt: "สวัสดี" })).toEqual({ text: "Hello", inputTokens: 12, outputTokens: 3 });
    expect(TEXT_TIMEOUT_MS).toBe(60_000);
    expect(sdk.generateContent).toHaveBeenCalledWith({
      model: "gemini-test",
      contents: "สวัสดี",
      config: { systemInstruction: "translate", httpOptions: { timeout: 60_000 } },
    });
  });

  it("refuses an empty answer", async () => {
    sdk.generateContent.mockResolvedValue({ text: "" });
    await expect(provider().generateText({ system: "s", prompt: "p" })).rejects.toThrow(/no text/);
    await expect(provider().generateText({ system: "s", prompt: "p" })).rejects.toBeInstanceOf(AiAnswerError);
  });

  it("refuses an answer that stopped early, and accepts one that finished", async () => {
    sdk.generateContent.mockResolvedValue({ text: "<p>Half an ans", candidates: [{ finishReason: "MAX_TOKENS" }] });
    await expect(provider().generateText({ system: "s", prompt: "p" })).rejects.toThrow("the model stopped early: MAX_TOKENS");
    await expect(provider().generateText({ system: "s", prompt: "p" })).rejects.toBeInstanceOf(AiAnswerError);
    sdk.generateContent.mockResolvedValue({ text: "Done", candidates: [{ finishReason: "STOP" }] });
    expect((await provider().generateText({ system: "s", prompt: "p" })).text).toBe("Done");
  });
});

describe("isRetryable", () => {
  it("retries quota and server errors only", () => {
    expect(isRetryable(new Error("429 Too Many Requests"))).toBe(true);
    expect(isRetryable(new Error("503 UNAVAILABLE"))).toBe(true);
    expect(isRetryable(new Error("400 INVALID_ARGUMENT"))).toBe(false);
  });
});
