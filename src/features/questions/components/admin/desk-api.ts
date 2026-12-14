/** Calls to /api/v1/admin/questions/* from the desk's client components, and the message of a failed call. */

import { ApiCallError } from "@/shared/lib/http/admin-fetch";

export { adminFetch, ApiCallError } from "@/shared/lib/http/admin-fetch";

export const API = "/api/v1/admin/questions";

/** The new-article form, filled from this answered question (plan 2D Task 3). */
export const convertHref = (id: string): string => `/admin/articles/new?fromQuestion=${encodeURIComponent(id)}`;

export const DESK_ERROR_KEYS: Record<string, string> = {
  QUESTION_CONFLICT: "desk.error.conflict",
  ASSIGNEE_INVALID: "desk.error.assignee",
  ANSWER_REQUIRED: "desk.error.answerRequired",
  VALIDATION_ERROR: "desk.error.validation",
  FORBIDDEN: "desk.error.forbidden",
  UNAUTHORIZED: "desk.error.forbidden",
  NOT_FOUND: "desk.error.notFound",
  NETWORK: "desk.error.network",
};

/** The message key to show for a failed desk call. */
export function deskErrorKey(error: unknown): string {
  return (error instanceof ApiCallError && DESK_ERROR_KEYS[error.code]) || "desk.error.generic";
}

/**
 * What the answer editor shows, and what it knows of the server's answer. `lastSeenServer`: the last
 * `question.answerHtml` this page looked at. `basedOn`: the `updatedAt` of the question whose answer the editor's
 * content is built on (set at mount, on adopting and on a replace; it does not move when the server's answer changes
 * under typing). `behind`: the server's answer changed while the person was typing: sending is refused until they look
 * at the latest. `revision`: the editor reads its value only when it mounts, so a new number mounts it again.
 * `sent`: the answer this person's own last save stored, until the refreshed question brings it (plan 2D decision 11):
 * that answer arriving under typing is theirs, not someone else's, so it does not make the editor `behind`.
 */
export interface AnswerState {
  answer: string;
  lastSeenServer: string;
  basedOn: string;
  dirty: boolean;
  behind: boolean;
  revision: number;
  sent: string | null;
}

export const initialAnswer = (server: string, version: string): AnswerState => ({
  answer: server,
  lastSeenServer: server,
  basedOn: version,
  dirty: false,
  behind: false,
  revision: 0,
  sent: null,
});

/** The person typed. */
export const typed = (state: AnswerState, html: string): AnswerState => ({ ...state, answer: html, dirty: true });

/**
 * A save of `sentHtml` went through; `stored` is the answer the server kept (sanitized: it may differ from what was
 * sent). `dirty` clears only when the editor still shows what was sent (nothing typed during the save). The stored
 * answer is remembered as this person's own: when the refreshed question brings it, it is noted, never `behind`.
 * The editor is not remounted now.
 */
export const saved = (state: AnswerState, sentHtml: string, stored: string = sentHtml): AnswerState => ({
  ...state,
  dirty: state.dirty && state.answer !== sentHtml,
  sent: stored,
});

/** The answer a save call says the server stored (`{ answerHtml }` of PUT …/draft), or null when it says none. */
export function storedAnswer(result: unknown): string | null {
  const html = typeof result === "object" && result !== null ? (result as { answerHtml?: unknown }).answerHtml : undefined;
  return typeof html === "string" ? html : null;
}

/** Throw what was typed away for the server's latest answer (also after this person's own action went through). */
export const loadLatest = (state: AnswerState, server: string, version: string): AnswerState => ({
  answer: server,
  lastSeenServer: server,
  basedOn: version,
  dirty: false,
  behind: false,
  revision: state.revision + 1,
  sent: null,
});

/**
 * The page looked at the server's answer (`server`, of the question version `version`). A new server answer is taken
 * only when nothing was typed; an answer equal to what the editor shows is only noted (no remount, the caret stays).
 * Under typing a new server answer is never taken: the state becomes `behind`, unless it is the answer this person's
 * own save stored (`sent`), which is only noted and moves `basedOn` (plan 2D decision 11). A newer row with the same answer only
 * moves `basedOn`. `force`: after this person's own submit, approve, return or assign, once the refreshed question has
 * arrived, the server's answer replaces what was typed. Returns `state` itself when nothing changes.
 */
export function seeServer(state: AnswerState, server: string, version: string, force: boolean): AnswerState {
  if (force) return loadLatest(state, server, version);
  if (server === state.lastSeenServer) return state.behind || version === state.basedOn ? state : { ...state, basedOn: version };
  if (state.dirty) {
    // The answer of this person's own save, back under more typing: the typing is now built on it.
    if (server === state.sent) return { ...state, lastSeenServer: server, basedOn: version, sent: null };
    return { ...state, lastSeenServer: server, behind: true };
  }
  if (server === state.answer) return { ...state, lastSeenServer: server, basedOn: version, behind: false, sent: null };
  return loadLatest(state, server, version);
}

/** The `seen` approve and return send: the version the typed answer is built on, or the page's when nothing was typed. */
export const seenFor = (state: AnswerState, pageVersion: string): string => (state.dirty ? state.basedOn : pageVersion);

/** The approve call sends the answer only when the reviewer changed it: otherwise the server sends the stored one. */
export const approveBody = (answer: string, dirty: boolean): { answerHtml?: string } => (dirty ? { answerHtml: answer } : {});
