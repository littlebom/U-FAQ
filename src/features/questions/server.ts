import "server-only";

/** The server-only face of the questions feature (spec 2). Other code imports from here, never from _internal. */
export { QUESTION_LIMITS, SUGGEST_LIMIT, SUGGEST_MIN_CHARS } from "./_internal/constants";
export { askEmailLimitKey, checkAskAttemptLimit, checkAskLimit, checkLinkLimit, checkSuggestLimit } from "./_internal/rate-limit";
export { askerStatus, type AskerQuestion, type AskerStatus } from "./_internal/asker-view";
export { MAX_FILE_BYTES, MAX_FILES, MAX_REQUEST_BYTES } from "./_internal/constants";
export { checkUploads, type CheckedUpload } from "./_internal/file-type";
export { askInput, type AskInput } from "./_internal/validation";
export { createQuestion, getAskerQuestion, openAskerAttachment, questionIdOfRef, questionUrl, refOfQuestion, verifyQuestion } from "./_internal/ask.service";
export { deleteQuestions, sweepUnverifiedQuestions } from "./_internal/cleanup";
export { AskEntry } from "./components/portal/ask-entry";
