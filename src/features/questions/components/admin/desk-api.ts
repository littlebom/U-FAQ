/** Calls to /api/v1/admin/questions/* from the desk's client components, and the message of a failed call. */

import { ApiCallError } from "@/shared/lib/http/admin-fetch";

export { adminFetch, ApiCallError } from "@/shared/lib/http/admin-fetch";

export const API = "/api/v1/admin/questions";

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
 * `question.answerHtml` this page looked at. `revision`: the editor reads its value only when it mounts, so a new
 * number mounts it again with `answer`.
 */
export interface AnswerState {
  answer: string;
  lastSeenServer: string;
  dirty: boolean;
  revision: number;
}

export const initialAnswer = (server: string): AnswerState => ({ answer: server, lastSeenServer: server, dirty: false, revision: 0 });

/** The person typed. */
export const typed = (state: AnswerState, html: string): AnswerState => ({ ...state, answer: html, dirty: true });

/**
 * A save of what the editor shows went through: only `dirty` clears. The server's answer is not assumed to be what was
 * sent (the server sanitizes it): it is taken when the refreshed question brings it, and the editor is not remounted now.
 */
export const saved = (state: AnswerState): AnswerState => (state.dirty ? { ...state, dirty: false } : state);

/**
 * The page looked at the server's answer (`server`, from the question prop). A server answer is taken only when it is
 * new (it differs from the last one seen) and nothing was typed; typing is never thrown away, but the answer is noted as
 * seen. `force`: after this person's own submit, approve, return or assign, once the refreshed question has arrived,
 * the server's answer replaces what was typed. Returns `state` itself when nothing changes.
 */
export function seeServer(state: AnswerState, server: string, force: boolean): AnswerState {
  if (force) return { answer: server, lastSeenServer: server, dirty: false, revision: state.revision + 1 };
  if (server === state.lastSeenServer) return state;
  if (state.dirty) return { ...state, lastSeenServer: server };
  return { answer: server, lastSeenServer: server, dirty: false, revision: state.revision + 1 };
}

/** The approve call sends the answer only when the reviewer changed it: otherwise the server sends the stored one. */
export const approveBody = (answer: string, dirty: boolean): { answerHtml?: string } => (dirty ? { answerHtml: answer } : {});
