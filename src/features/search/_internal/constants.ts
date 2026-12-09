/** Spec §8: the tuning numbers of indexing and search, in this one file. Plan 1D decisions 5, 9–14. */

/** Longest chunk body, in code points (spec §8 step 3). */
export const MAX_CHUNK_CHARS = 2000;
/** Lowest cosine similarity a chunk needs to count as a match by meaning (spec §8 step 3). */
export const SEMANTIC_MIN_SIMILARITY = 0.35;
/** How many chunks the meaning search and how many articles the word search keep before fusion. */
export const CANDIDATE_LIMIT = 30;
/** Reciprocal Rank Fusion constant: 1 / (RRF_K + rank). */
export const RRF_K = 60;
/** Articles returned by searchArticles. */
export const RESULT_LIMIT = 10;
/** Lowest pg_trgm word_similarity a title, excerpt or text needs to count as a match by words (plan decision 9). */
export const LEXICAL_MIN_SIMILARITY = 0.3;
/** How long a search waits for the query embedding (spec §8 step 3). */
export const QUERY_EMBED_TIMEOUT_MS = 3000;
export const QUERY_MIN_CHARS = 2;
export const QUERY_MAX_CHARS = 200;
/** Longest snippet shown under a result. */
export const SNIPPET_CHARS = 240;
export const KNOWLEDGE_DEFAULT_LIMIT = 5;
export const KNOWLEDGE_MAX_LIMIT = 20;
/** Searches per client IP per window (spec §8 public API). */
export const SEARCH_RATE_LIMIT = { limit: 30, windowSec: 60 } as const;
/** sweep-pending-index: how often, and how long a translation must have been PENDING (spec §7). */
export const SWEEP_EVERY_MS = 10 * 60_000;
export const SWEEP_MIN_AGE_MS = 5 * 60_000;
/** Attempts of one index-translation job (spec §7). */
export const INDEX_ATTEMPTS = 3;
