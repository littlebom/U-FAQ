import { GoogleGenAI } from "@google/genai";
import { logger } from "@/shared/lib/infra/logger";
import { AiAnswerError } from "./errors";
import { EMBEDDING_DIMENSIONS, type AiProvider, type EmbedKind } from "./types";
import { normalize } from "./vector";

/** Ported from SRC shared/lib/ai/embeddings.ts (spec §12): per-text requests, a few at a time, retried on quota and 5xx. */
export const EMBEDDING_MODEL = "gemini-embedding-001";
const CONCURRENCY = 8;
const MAX_ATTEMPTS = 3;
const BASE_BACKOFF_MS = 500;
/** One text-model call may take this long. A hung call would otherwise hold the single worker for minutes. */
export const TEXT_TIMEOUT_MS = 60_000;

const TASK_TYPE: Record<EmbedKind, string> = { document: "RETRIEVAL_DOCUMENT", query: "RETRIEVAL_QUERY" };

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
/**
 * What a log line may say about a provider error: its name and its HTTP status or code, never its message. A message
 * can echo the input, and a visitor's chat question is embedded.
 */
function failure(err: unknown): { err: string; status?: number; code?: string | number } {
  const out: { err: string; status?: number; code?: string | number } = { err: err instanceof Error ? err.name : typeof err };
  if (err === null || typeof err !== "object") return out;
  const { status, code } = err as { status?: unknown; code?: unknown };
  if (typeof status === "number") out.status = status;
  if (typeof code === "string" || typeof code === "number") out.code = code;
  return out;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** 429 (quota) and 5xx (the provider's own trouble) are worth another try; anything else is not. */
export function isRetryable(err: unknown): boolean {
  return /\b429\b|rate limit|quota|resource_exhausted|\b50[0234]\b|unavailable|deadline/i.test(message(err));
}

export interface GeminiOptions {
  apiKey: string;
  textModel: string;
  /** tests pass a no-op */
  sleep?: (ms: number) => Promise<void>;
}

export function createGeminiProvider({ apiKey, textModel, sleep = wait }: GeminiOptions): AiProvider {
  const ai = new GoogleGenAI({ apiKey });

  async function embedOne(text: string, kind: EmbedKind, index: number): Promise<number[]> {
    let lastErr: unknown;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        const result = await ai.models.embedContent({
          model: EMBEDDING_MODEL,
          contents: text,
          config: { outputDimensionality: EMBEDDING_DIMENSIONS, taskType: TASK_TYPE[kind] },
        });
        const values = result.embeddings?.[0]?.values;
        if (!values || values.length !== EMBEDDING_DIMENSIONS) {
          throw new Error(`the embedding has ${values?.length ?? 0} dimensions, expected ${EMBEDDING_DIMENSIONS}`);
        }
        // Gemini scales only its 3072-dimension output to length 1.
        return normalize(values);
      } catch (err) {
        lastErr = err;
        if (attempt === MAX_ATTEMPTS || !isRetryable(err)) break;
        const waitMs = BASE_BACKOFF_MS * 2 ** (attempt - 1) + (index % 7) * 40;
        logger.warn("embedding failed, retrying", { component: "ai", attempt, waitMs, ...failure(err) });
        await sleep(waitMs);
      }
    }
    throw lastErr;
  }

  return {
    name: "gemini",
    embeddingModel: EMBEDDING_MODEL,
    textModel,
    async embed(texts, kind) {
      const out: number[][] = new Array(texts.length);
      for (let i = 0; i < texts.length; i += CONCURRENCY) {
        const slice = texts.slice(i, i + CONCURRENCY);
        const settled = await Promise.allSettled(slice.map((text, j) => embedOne(text, kind, i + j)));
        const failed = settled.filter((r): r is PromiseRejectedResult => r.status === "rejected");
        if (failed.length > 0) {
          throw new Error(`embedding failed for ${failed.length} of ${slice.length} texts: ${message(failed[0].reason)}`);
        }
        settled.forEach((r, j) => {
          out[i + j] = (r as PromiseFulfilledResult<number[]>).value;
        });
      }
      return out;
    },
    async generateText({ system, prompt, json, timeoutMs }) {
      const result = await ai.models.generateContent({
        model: textModel,
        contents: prompt,
        config: {
          systemInstruction: system,
          httpOptions: { timeout: timeoutMs ?? TEXT_TIMEOUT_MS },
          ...(json ? { responseMimeType: "application/json" } : {}),
        },
      });
      // An answer cut off by the token limit or a filter is not a translation (plan 1E decision 5). The reason is an enum name, never text.
      const finishReason = result.candidates?.[0]?.finishReason;
      if (finishReason && finishReason !== "STOP") throw new AiAnswerError(`the model stopped early: ${finishReason}`);
      const text = (result.text ?? "").trim();
      if (!text) throw new AiAnswerError("the model returned no text");
      return {
        text,
        inputTokens: result.usageMetadata?.promptTokenCount ?? 0,
        outputTokens: result.usageMetadata?.candidatesTokenCount ?? 0,
      };
    },
  };
}
