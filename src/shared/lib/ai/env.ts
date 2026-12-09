/** SRC shared/lib/ai/text-models.ts DEFAULT_TEXT_MODEL (checked 2026-11-30; plan 1D Task 1 step 1 checks it again). */
export const DEFAULT_TEXT_MODEL = "gemini-4-hydrogen";

export type AiEnv = { provider: "fake" } | { provider: "gemini"; apiKey: string; textModel: string };

/** The AI settings (spec §14). Errors name the variable, never its value: the key must not reach a log. */
export function readAiEnv(env: Record<string, string | undefined>): AiEnv {
  const production = env.NODE_ENV === "production";
  const provider = env.AI_PROVIDER?.trim() || (production ? "" : "fake");
  if (provider === "fake") {
    if (production) throw new Error("Invalid AI environment: AI_PROVIDER=fake is for development and tests only");
    return { provider: "fake" };
  }
  if (provider !== "gemini") {
    throw new Error(`Invalid AI environment: AI_PROVIDER must be "gemini" or "fake"${provider ? "" : " (it is required in production)"}`);
  }
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new Error("Invalid AI environment: GEMINI_API_KEY is required when AI_PROVIDER=gemini");
  return { provider: "gemini", apiKey, textModel: env.GEMINI_TEXT_MODEL?.trim() || DEFAULT_TEXT_MODEL };
}
