import { EMBEDDING_DIMENSIONS, type AiProvider } from "./types";
import { normalize } from "./vector";

/** FNV-1a over code points: a fixed hash, so the same text always lands on the same dimensions. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (const ch of text) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/**
 * The `fake` provider's embedding (spec §8): the character trigrams of the text, counted into 768 hashed dimensions and
 * scaled to length 1. Texts that share wording point the same way. No network; the same text always gives the same vector.
 */
export function fakeEmbedding(text: string): number[] {
  const chars = Array.from(text.toLowerCase().replace(/\s+/g, " ").trim());
  const counts = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  if (chars.length === 0) {
    counts[0] = 1;
    return counts;
  }
  const size = Math.min(3, chars.length);
  for (let i = 0; i + size <= chars.length; i++) counts[hash(chars.slice(i, i + size).join("")) % EMBEDDING_DIMENSIONS] += 1;
  return normalize(counts);
}

/** For development, tests and E2E: deterministic, offline. Refused in production (env.ts). */
export const fakeProvider: AiProvider = {
  name: "fake",
  embeddingModel: "fake-embedding",
  textModel: "fake-text",
  async embed(texts) {
    return texts.map(fakeEmbedding);
  },
  async generateText({ system, prompt }) {
    const text = `[fake] ${prompt}`;
    return { text, inputTokens: Array.from(system + prompt).length, outputTokens: Array.from(text).length };
  },
};
