import type { Locale } from "@/shared/lib/i18n/config";
import type { ArticleStatus } from "./types";

export type EnglishStatus =
  | { ok: true; en: ArticleStatus | null; cascaded: boolean }
  | { ok: false; code: "EN_NEEDS_TH_PUBLISHED" };

/**
 * The two-language rule (spec §4). English may be published only while Thai is published. When Thai goes back to draft
 * and the request says nothing about English, a published English goes back to draft with it (`cascaded`).
 * `currentEn` is null when the article has no English translation; `requestedEn` is undefined when the request does
 * not set an English status.
 */
export function resolveEnglishStatus(input: {
  currentEn: ArticleStatus | null;
  nextTh: ArticleStatus;
  requestedEn?: ArticleStatus;
}): EnglishStatus {
  const { currentEn, nextTh, requestedEn } = input;
  if (requestedEn === "PUBLISHED" && nextTh !== "PUBLISHED") return { ok: false, code: "EN_NEEDS_TH_PUBLISHED" };
  if (requestedEn !== undefined) return { ok: true, en: requestedEn, cascaded: false };
  if (currentEn === "PUBLISHED" && nextTh === "DRAFT") return { ok: true, en: "DRAFT", cascaded: true };
  return { ok: true, en: currentEn, cascaded: false };
}

/**
 * The publication and index columns to write when a translation is saved with `status` (spec §4, §8).
 * Published: waiting for the index (plan 1D runs it). Draft: not indexed. `publishedAt` is the first publication.
 */
export function publishFields(previous: { publishedAt: Date | null } | null, status: ArticleStatus, now: Date) {
  const publishedAt = previous?.publishedAt ?? (status === "PUBLISHED" ? now : null);
  return status === "PUBLISHED"
    ? { publishedAt, indexStatus: "PENDING" as const, indexError: null }
    : { publishedAt, indexStatus: "NONE" as const, indexError: null, indexedAt: null };
}

/** From an article's published translations: the one in `locale`, else the Thai one (spec §4, §6), else null. */
export function pickTranslation<T extends { locale: Locale }>(published: readonly T[], locale: Locale): T | null {
  return published.find((t) => t.locale === locale) ?? published.find((t) => t.locale === "th") ?? null;
}
