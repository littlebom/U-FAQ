import type { PublicArticleLink } from "@/features/articles";
import type { Locale } from "@/shared/lib/i18n/config";

/** One Portal search result: the article as a link, its fused score, and the text to show under it. */
export interface SearchHit extends PublicArticleLink {
  score: number;
  snippet: string | null;
}

export interface SearchResult {
  /** the normalized query */
  query: string;
  hits: SearchHit[];
  /** "unavailable": the query could not be embedded, so only exact words were searched (spec §10) · "off": the caller asked for words only */
  semantic: "ok" | "unavailable" | "off";
}

/** One chunk for the chatbot (spec §8 searchKnowledge). `score` is the cosine similarity. */
export interface KnowledgeChunk {
  articleId: string;
  translationId: string;
  locale: Locale;
  title: string;
  slug: string;
  chunkText: string;
  score: number;
}
