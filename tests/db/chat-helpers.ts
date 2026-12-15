import type { AiProvider, GenerateTextInput } from "@/shared/lib/ai/types";
import { axisProvider } from "./search-helpers";

const ANSWER = JSON.stringify({ answerable: true, answer: "ลงทะเบียนได้ที่เว็บทะเบียน", sources: [1] });

/**
 * The provider of the chat db tests: embeddings as axisProvider gives them (a text that matches patterns[i] points
 * along axis i), and a text model the test scripts. `state.calls` collects every text call; `state.answer` and
 * `state.rewrite` give the reply of a JSON call and of a plain call; `state.failing` makes a text call throw;
 * `state.hang` makes it never answer; `state.beforeReply` runs before a text call answers.
 */
export function chatProvider(patterns: RegExp[]) {
  const { provider: base, state: embed } = axisProvider(patterns);
  const state = {
    embed,
    calls: [] as GenerateTextInput[],
    answer: ANSWER,
    rewrite: "นิสิตต่างชาติลงทะเบียนอย่างไร",
    failing: false,
    hang: false,
    beforeReply: undefined as (() => Promise<void>) | undefined,
  };
  const reset = () => {
    state.calls = [];
    state.answer = ANSWER;
    state.rewrite = "นิสิตต่างชาติลงทะเบียนอย่างไร";
    state.failing = false;
    state.hang = false;
    state.beforeReply = undefined;
    embed.failing = false;
  };
  const provider: AiProvider = {
    ...base,
    name: "chat-test",
    textModel: "chat-test",
    async generateText(input) {
      state.calls.push(input);
      if (state.hang) return new Promise(() => undefined);
      if (state.failing) throw new Error("the text model is down");
      if (state.beforeReply) await state.beforeReply();
      return { text: input.json ? state.answer : state.rewrite, inputTokens: 10, outputTokens: 5 };
    },
  };
  return { provider, state, reset };
}
