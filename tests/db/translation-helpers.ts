import { translateQueue } from "@/features/translation/_internal/translate-queue";
import type { AiProvider } from "@/shared/lib/ai/types";

/**
 * A provider for the translation db tests: it answers "[en] " + the prompt. `state.calls` collects every call;
 * `state.failing` makes it throw like a model outage; `state.reply` replaces the answer; a call waits for `state.hold`.
 */
export function translatorProvider() {
  const state = {
    calls: [] as Array<{ system: string; prompt: string }>,
    failing: false,
    hold: null as Promise<void> | null,
    reply: null as null | ((prompt: string) => string),
  };
  const provider: AiProvider = {
    name: "translator-test",
    embeddingModel: "translator-test",
    textModel: "translator-test",
    async embed() {
      throw new Error("not used in these tests");
    },
    async generateText(input) {
      state.calls.push(input);
      if (state.hold) await state.hold;
      if (state.failing) throw new Error("the model is down");
      return { text: state.reply ? state.reply(input.prompt) : `[en] ${input.prompt}`, inputTokens: 3, outputTokens: 5 };
    },
  };
  return { provider, state };
}

export async function clearTranslateQueue(): Promise<void> {
  await translateQueue.queue()?.obliterate({ force: true });
}

/** Reads until `done` accepts the value, every 100 ms, and returns it. Throws after `timeoutMs`. */
export async function until<T>(read: () => Promise<T>, done: (value: T) => boolean, timeoutMs = 15_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (done(value)) return value;
    if (Date.now() > deadline) throw new Error(`still ${JSON.stringify(value)} after ${timeoutMs} ms`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}
