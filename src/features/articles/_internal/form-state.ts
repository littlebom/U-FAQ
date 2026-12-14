import type { Locale } from "@/shared/lib/i18n/config";
import type { AdminArticle, AdminTranslation, ArticleStatus, ArticleType } from "./types";

/** One language in the article form. */
export interface LocaleForm {
  title: string;
  excerpt: string;
  content: string;
  status: ArticleStatus;
}

/** The article form. `categoryId` is "" for no category (the value of the select's first option). */
export interface ArticleFormState {
  type: ArticleType;
  categoryId: string;
  sortOrder: number;
  th: LocaleForm;
  en: LocaleForm;
}

const EMPTY_LOCALE: LocaleForm = { title: "", excerpt: "", content: "", status: "DRAFT" };

function toLocaleForm(translation: AdminTranslation | null): LocaleForm {
  if (!translation) return { ...EMPTY_LOCALE };
  return { title: translation.title, excerpt: translation.excerpt ?? "", content: translation.content, status: translation.status };
}

/** What a new article may start from (an answered question, through the questions feature): Thai only, a draft. */
export interface FormSeed {
  title: string;
  content: string;
  categoryId: string | null;
}

export function toFormState(article: AdminArticle | null, seed?: FormSeed): ArticleFormState {
  if (article === null && seed) {
    return {
      type: "FAQ",
      categoryId: seed.categoryId ?? "",
      sortOrder: 0,
      th: { title: seed.title, excerpt: "", content: seed.content, status: "DRAFT" },
      en: { ...EMPTY_LOCALE },
    };
  }
  return {
    type: article?.type ?? "FAQ",
    categoryId: article?.categoryId ?? "",
    sortOrder: article?.sortOrder ?? 0,
    th: toLocaleForm(article?.th ?? null),
    en: toLocaleForm(article?.en ?? null),
  };
}

/** True for HTML without text: "", the editor's empty `<p></p>`, or only spaces and line breaks. */
export function isBlankHtml(html: string): boolean {
  return html.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim() === "";
}

/** English is part of the article once it has a title or content. */
export function hasEnglish(state: ArticleFormState): boolean {
  return state.en.title.trim() !== "" || !isBlankHtml(state.en.content);
}

/** The status selects follow spec §4: Thai back to draft takes English with it; English cannot be published beside a Thai draft. */
export function withStatus(state: ArticleFormState, locale: Locale, status: ArticleStatus): ArticleFormState {
  if (locale === "th") {
    const en = status === "DRAFT" ? { ...state.en, status: "DRAFT" as const } : state.en;
    return { ...state, th: { ...state.th, status }, en };
  }
  if (status === "PUBLISHED" && state.th.status !== "PUBLISHED") return state;
  return { ...state, en: { ...state.en, status } };
}

/** The message key of the first thing that stops a save, or null. The API checks the same rules again. */
export function formProblem(state: ArticleFormState): string | null {
  const english = hasEnglish(state);
  if (state.th.title.trim() === "") return "art.problem.thTitle";
  if (english && state.en.title.trim() === "") return "art.problem.enTitle";
  if (english && state.en.status === "PUBLISHED" && state.th.status !== "PUBLISHED") return "content.error.enNeedsTh";
  if (state.th.status === "PUBLISHED" && isBlankHtml(state.th.content)) return "content.error.contentRequired";
  if (english && state.en.status === "PUBLISHED" && isBlankHtml(state.en.content)) return "content.error.contentRequired";
  return null;
}

/** The body the form sends. `en` is left out when English never existed, and null to delete it. */
export interface ArticlePayload {
  type: ArticleType;
  categoryId: string | null;
  sortOrder: number;
  th: LocaleForm;
  en?: LocaleForm | null;
}

/**
 * The body for POST /api/v1/admin/articles and PATCH /api/v1/admin/articles/[id]. English is sent when it is filled;
 * `en: null` (delete it) when it was saved before and is now empty; left out when it never existed.
 */
export function toPayload(state: ArticleFormState, hadEnglish: boolean): ArticlePayload {
  const base: ArticlePayload = {
    type: state.type,
    categoryId: state.categoryId || null,
    sortOrder: state.sortOrder,
    th: { ...state.th },
  };
  if (hasEnglish(state)) return { ...base, en: { ...state.en } };
  return hadEnglish ? { ...base, en: null } : base;
}

/**
 * Why "ร่างคำแปลด้วย AI" is off, as a message key, or null when a draft can be requested (spec §6 step 1). The job
 * translates the saved Thai text, so the article must be saved and the form must hold no unsaved change. The API
 * checks the same rules again.
 */
export function draftProblem(saved: AdminArticle | null, dirty: boolean): string | null {
  if (!saved || dirty) return "art.draft.needSave";
  if (isBlankHtml(saved.th.content)) return "art.draft.needThai";
  if (saved.en?.status === "PUBLISHED") return "art.draft.enPublished";
  return null;
}

/**
 * How long the form waits for a running draft before it gives up (plan 1E final review). Saving is locked while a draft
 * runs; with the worker down or a model call hung, the lock would otherwise never end.
 */
export const DRAFT_WAIT_MS = 5 * 60_000;

/** The form has waited for the draft it started or picked up at `startedAt` (ms) as long as it will. */
export function draftWaitExpired(startedAt: number, now: number): boolean {
  return now - startedAt >= DRAFT_WAIT_MS;
}
