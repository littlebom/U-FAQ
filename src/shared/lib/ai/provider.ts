import "server-only";
import { readAiEnv } from "./env";
import { fakeProvider } from "./fake";
import { createGeminiProvider } from "./gemini";
import { metered } from "./metered";
import type { AiProvider } from "./types";
import { recordAiUsage } from "./usage";

let base: AiProvider | null = null;
let override: AiProvider | null = null;
let current: { from: AiProvider; provider: AiProvider } | null = null;

function baseProvider(): AiProvider {
  if (!base) {
    const env = readAiEnv(process.env);
    base = env.provider === "gemini" ? createGeminiProvider({ apiKey: env.apiKey, textModel: env.textModel }) : fakeProvider;
  }
  return base;
}

/** The provider chosen by AI_PROVIDER (spec §8), recording every call in ai_usage. Built on first use. */
export function getAi(): AiProvider {
  const from = override ?? baseProvider();
  if (current?.from !== from) current = { from, provider: metered(from, recordAiUsage) };
  return current.provider;
}

/** Db tests only: use `provider` in place of AI_PROVIDER's (null goes back). Its calls are still recorded. */
export function setAiProviderForTests(provider: AiProvider | null): void {
  override = provider;
}
