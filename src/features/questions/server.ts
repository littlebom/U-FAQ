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
export {
  claimQuestions,
  countMyAnsweredQuestions,
  getMyQuestion,
  getMyQuestionRef,
  listMyQuestions,
  openMyAttachment,
  MY_QUESTIONS_PAGE_SIZE,
  type MyQuestionRow,
} from "./_internal/account.service";
export { accountQuestionUrl } from "./_internal/notify";
export { approveInput, assignInput, closeInput, deskListQuery, draftInput, returnInput, submitInput, DESK_PAGE_SIZE, type CloseInput, type DeskListQuery } from "./_internal/desk.validation";
export { canConvert, canSeeQuestion, defaultDeskTab, deskTabsFor, deskTabWhere, isQuestionManager, type DeskTab } from "./_internal/visibility";
export {
  approveAnswer,
  assignQuestion,
  closeQuestion,
  countDeskWork,
  getDeskCounts,
  getDeskQuestion,
  listAssignees,
  listDeskQuestions,
  openDeskAttachment,
  resendAnswerEmail,
  returnAnswer,
  saveDraft,
  submitAnswer,
} from "./_internal/desk.service";
export type { DeskCounts, DeskListItem, DeskQuestion } from "./_internal/desk.types";
export { DeskOverviewCard } from "./components/admin/desk-overview-card";
export { convertQuestion, getConvertSource, type ConvertSource } from "./_internal/convert.service";
export { recordAnswerEmail, registerAnswerEmailStatus } from "./_internal/email-status";
export { AskEntry } from "./components/portal/ask-entry";
export { AskerQuestionView } from "./components/portal/asker-question-view";
export { MyQuestionsList } from "./components/portal/my-questions-list";
export { MyQuestionsEmpty, MyQuestionsHead } from "./components/portal/my-questions-head";
export { RecentQuestions } from "./components/portal/recent-questions";
