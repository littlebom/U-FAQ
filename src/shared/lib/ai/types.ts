/** The AI provider interface (spec §8). One for the app: search embeddings now, translation drafts from plan 1E. */
export const EMBEDDING_DIMENSIONS = 768; // article_chunks.embedding is vector(768)

export type EmbedKind = "document" | "query";

export interface GeneratedText {
  text: string;
  inputTokens: number;
  outputTokens: number;
}

export interface AiProvider {
  /** "gemini" or "fake"; a db-test provider may use another name */
  readonly name: string;
  readonly embeddingModel: string;
  readonly textModel: string;
  /** one vector of EMBEDDING_DIMENSIONS numbers and length 1 per text, in the order of `texts` */
  embed(texts: string[], kind: EmbedKind): Promise<number[][]>;
  generateText(input: { system: string; prompt: string }): Promise<GeneratedText>;
}
