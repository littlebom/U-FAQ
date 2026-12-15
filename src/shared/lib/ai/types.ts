/** The AI provider interface (spec §8). One for the app: search embeddings now, translation drafts from plan 1E. */
export const EMBEDDING_DIMENSIONS = 768; // article_chunks.embedding is vector(768)

export type EmbedKind = "document" | "query";

export interface GeneratedText {
  text: string;
  inputTokens: number;
  outputTokens: number;
}

/** What a text call is recorded as in ai_usage. */
export type TextFeature = "TRANSLATE" | "CHAT";

export interface GenerateTextInput {
  system: string;
  prompt: string;
  /** what the call is recorded as in ai_usage · default "TRANSLATE" */
  feature?: TextFeature;
  /** ask for a JSON document instead of prose */
  json?: boolean;
  /** how long the call may take · default 60 s */
  timeoutMs?: number;
}

/**
 * A prompt wraps the text a person typed in these tags: the instructions call it data, and the fake provider answers
 * about that part only.
 */
export const FOCUS_OPEN = "<question>";
export const FOCUS_CLOSE = "</question>";

export interface AiProvider {
  /** "gemini" or "fake"; a db-test provider may use another name */
  readonly name: string;
  readonly embeddingModel: string;
  readonly textModel: string;
  /** one vector of EMBEDDING_DIMENSIONS numbers and length 1 per text, in the order of `texts` */
  embed(texts: string[], kind: EmbedKind): Promise<number[][]>;
  generateText(input: GenerateTextInput): Promise<GeneratedText>;
}
