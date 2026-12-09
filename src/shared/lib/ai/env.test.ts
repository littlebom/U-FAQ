import { describe, expect, it } from "vitest";
import { DEFAULT_TEXT_MODEL, readAiEnv } from "./env";

describe("readAiEnv", () => {
  it("uses the fake provider by default outside production", () => {
    expect(readAiEnv({ NODE_ENV: "development" })).toEqual({ provider: "fake" });
    expect(readAiEnv({ NODE_ENV: "test", AI_PROVIDER: " fake " })).toEqual({ provider: "fake" });
  });

  it("requires a provider in production and refuses the fake one there", () => {
    expect(() => readAiEnv({ NODE_ENV: "production" })).toThrow(/AI_PROVIDER.*required in production/);
    expect(() => readAiEnv({ NODE_ENV: "production", AI_PROVIDER: "fake" })).toThrow(/development and tests only/);
  });

  it("reads the Gemini key and the text model, with the default model when none is set", () => {
    expect(readAiEnv({ AI_PROVIDER: "gemini", GEMINI_API_KEY: "k" })).toEqual({ provider: "gemini", apiKey: "k", textModel: DEFAULT_TEXT_MODEL });
    expect(readAiEnv({ AI_PROVIDER: "gemini", GEMINI_API_KEY: "k", GEMINI_TEXT_MODEL: "m" })).toMatchObject({ textModel: "m" });
  });

  it("refuses Gemini without a key and an unknown provider, without echoing any value", () => {
    expect(() => readAiEnv({ AI_PROVIDER: "gemini", GEMINI_API_KEY: " " })).toThrow(/GEMINI_API_KEY is required/);
    expect(() => readAiEnv({ AI_PROVIDER: "openai-secret-value" })).toThrow(/must be "gemini" or "fake"/);
    expect(() => readAiEnv({ AI_PROVIDER: "openai-secret-value" })).not.toThrow(/openai-secret-value/);
  });
});
