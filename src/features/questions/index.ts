/** The client-safe face of the questions feature (spec 2). Plans 2B to 2D add components here. */
export {
  assignable,
  transition,
  type QuestionAction,
  type QuestionActor,
  type QuestionStatus,
  type TransitionActor,
  type TransitionResult,
} from "./_internal/transitions";
export { canSeeQuestion, defaultDeskTab, deskTabsFor, isQuestionManager, type DeskTab } from "./_internal/visibility";
export { ANSWER_MAX, CLOSE_REASONS, NOTE_MAX, type CloseReason } from "./_internal/desk.validation";
export type { AskerQuestion, AskerStatus } from "./_internal/asker-view";
export { myQuestionsView } from "./_internal/my-questions-pager";
export { BODY_MAX, BODY_MIN, MAX_FILE_BYTES, MAX_FILES, NAME_MAX, SUGGEST_DEBOUNCE_MS, SUGGEST_MIN_CHARS, TITLE_MAX, TITLE_MIN, UNVERIFIED_DAYS } from "./_internal/constants";
export { QuestionStatusChip } from "./components/admin/question-status-chip";
export { AskForm } from "./components/portal/ask-form";
export { VerifyButton } from "./components/portal/verify-button";
export { QuestionDesk } from "./components/admin/question-desk";
export { QuestionTimeline } from "./components/admin/question-timeline";
