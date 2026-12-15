import { EMBEDDING_DIMENSIONS, FOCUS_CLOSE, FOCUS_OPEN, type AiProvider } from "./types";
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

/** A prompt that contains this makes the fake's generateText fail, so dev and E2E can see a failed translation (plan 1E decision 14). */
export const FAKE_FAIL_MARK = "[[fail]]";

/** A tagged part that contains this makes the fake's JSON answer say "cannot answer" (spec 3 §12). */
export const FAKE_NO_ANSWER_MARK = "[[no-answer]]";

/** The text between the last FOCUS_OPEN and the FOCUS_CLOSE after it, or null. */
function focusOf(prompt: string): string | null {
  const start = prompt.lastIndexOf(FOCUS_OPEN);
  if (start === -1) return null;
  const end = prompt.indexOf(FOCUS_CLOSE, start);
  return end === -1 ? null : prompt.slice(start + FOCUS_OPEN.length, end).trim();
}

/** For development, tests and E2E: deterministic, offline. Refused in production (env.ts). */
export const fakeProvider: AiProvider = {
  name: "fake",
  embeddingModel: "fake-embedding",
  textModel: "fake-text",
  async embed(texts) {
    return texts.map(fakeEmbedding);
  },
  async generateText({ system, prompt, json }) {
    if (prompt.includes(FAKE_FAIL_MARK)) throw new Error("the fake model was asked to fail");
    const focus = focusOf(prompt);
    const text = json
      ? JSON.stringify(
          focus?.includes(FAKE_NO_ANSWER_MARK)
            ? { answerable: false, answer: "", sources: [] }
            : { answerable: true, answer: `[fake] ${focus ?? prompt}`, sources: [1] },
        )
      : (focus ?? `[fake] ${prompt}`);
    return { text, inputTokens: Array.from(system + prompt).length, outputTokens: Array.from(text).length };
  },
};
