import type { AiProvider } from "./types";

/** The AiFeature enum of prisma/schema.prisma, without importing the Prisma client. */
export type AiFeatureName = "EMBED_DOCUMENT" | "EMBED_QUERY" | "TRANSLATE" | "CHAT";

export interface AiUsageEntry {
  feature: AiFeatureName;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

export type UsageRecorder = (entry: AiUsageEntry) => Promise<void>;

/**
 * The provider with one usage entry per successful call (spec §8: every call is recorded in AiUsage). Embedding APIs
 * return no token count, so embeddings record 0 tokens. A failed record never fails the call.
 */
export function metered(provider: AiProvider, record: UsageRecorder): AiProvider {
  const safely = (entry: AiUsageEntry) => record(entry).catch(() => undefined);
  return {
    name: provider.name,
    embeddingModel: provider.embeddingModel,
    textModel: provider.textModel,
    async embed(texts, kind) {
      if (texts.length === 0) return [];
      const vectors = await provider.embed(texts, kind);
      await safely({ feature: kind === "query" ? "EMBED_QUERY" : "EMBED_DOCUMENT", model: provider.embeddingModel, inputTokens: 0, outputTokens: 0 });
      return vectors;
    },
    async generateText(input) {
      const out = await provider.generateText(input);
      await safely({ feature: input.feature ?? "TRANSLATE", model: provider.textModel, inputTokens: out.inputTokens, outputTokens: out.outputTokens });
      return out;
    },
  };
}
