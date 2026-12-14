import "server-only";

/** The server-only face of the questions feature (spec 2). Other code imports from here, never from _internal. */
export { QUESTION_LIMITS, SUGGEST_LIMIT, SUGGEST_MIN_CHARS } from "./_internal/constants";
export { checkAskLimit, checkLinkLimit, checkSuggestLimit } from "./_internal/rate-limit";
