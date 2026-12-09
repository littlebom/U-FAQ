import "server-only";

/** The server-only face of the search feature. Other code imports from here, never from _internal. */
export { enqueueIndexJobs } from "./_internal/index-queue";
export { normalizeQuery, type QueryCheck } from "./_internal/query";
export { searchArticles, searchKnowledge } from "./_internal/search.service";
export type { KnowledgeChunk, SearchHit, SearchResult } from "./_internal/types";
export { checkSearchRateLimit } from "./_internal/rate-limit";
export { searchApiQuery } from "./_internal/validation";
export { SearchResults } from "./components/search-results";
