/** Spec 3 §3: every number of the chatbot, in this one file. Client-safe. */

/** Longest message a person may send, in code points. */
export const MESSAGE_MAX_CHARS = 500;
/** Longest question the search takes (search's QUERY_MAX_CHARS); a longer message is rewritten first. */
export const STANDALONE_MAX_CHARS = 200;
/** Questions in one conversation; turns that ended in ERROR do not count. */
export const TURNS_PER_CONVERSATION = 20;
/** Earlier turns shown to the model that rewrites a follow-up question. */
export const HISTORY_TURNS = 3;
/** How much of an earlier answer the rewrite prompt carries. */
export const HISTORY_ANSWER_CHARS = 600;
/** Passages given to the model that answers. */
export const PASSAGE_LIMIT = 6;
/** Longest answer that is stored and shown; a longer one is an ERROR. */
export const ANSWER_MAX_CHARS = 4000;
/** One question, from the first AI call to the verdict. */
export const TURN_TIMEOUT_MS = 30_000;
/** One model call inside it. */
export const MODEL_TIMEOUT_MS = 25_000;
/** Questions per hour: per client IP for someone who is not signed in, per account otherwise. */
export const CHAT_LIMITS = { perIp: { limit: 20, windowSec: 3600 }, perUser: { limit: 40, windowSec: 3600 } } as const;
/** Conversations on one page of "บทสนทนาของฉัน". */
export const MY_CONVERSATIONS_PAGE_SIZE = 20;
/** The request header that carries the token of a conversation of someone who is not signed in. */
export const CHAT_TOKEN_HEADER = "x-chat-token";
/** A conversation is deleted this many days after its last message (spec 3 §10). */
export const RETENTION_DAYS = 90;
/** How often the worker deletes old conversations. */
export const SWEEP_CHAT_EVERY_MS = 24 * 60 * 60_000;
