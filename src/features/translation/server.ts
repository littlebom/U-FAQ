import "server-only";

/** The server-only face of the translation feature. Other code imports from here, never from _internal. */
export { getTranslationDraftStatus, requestTranslationDraft } from "./_internal/draft-request";
export { translationDraftInput } from "./_internal/validation";
