import type { Locale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";
import { relativeTime } from "./format";
import type { NeedItem, NeedKind } from "./types";

/** One row of the "needs action" card, with its texts already in the reader's language. */
export interface NeedRow {
  key: string;
  kind: NeedKind;
  articleId: string;
  /** the article's edit page */
  href: string;
  title: string;
  /** "category · what is wrong" */
  detail: string;
}

function reason(locale: Locale, item: NeedItem, now: Date): string {
  if (item.kind === "aiDraft") return translate(locale, "dash.needs.detail.aiDraft", { when: relativeTime(locale, item.at, now) });
  if (item.kind === "indexFailed") return translate(locale, `dash.needs.detail.indexFailed.${item.locale ?? "th"}`);
  return translate(locale, "dash.needs.detail.noEnglish");
}

/**
 * The rows the card shows. Built on the server, so the client component only filters them: a relative time worked out
 * again in the browser could differ from the server's and break hydration.
 */
export function needRows(locale: Locale, items: readonly NeedItem[], now: Date): NeedRow[] {
  return items.map((item) => ({
    key: `${item.kind}-${item.articleId}-${item.locale ?? "th"}`,
    kind: item.kind,
    articleId: item.articleId,
    href: `/admin/articles/${item.articleId}`,
    title: item.title,
    detail: `${item.categoryName ?? translate(locale, "art.noCategory")} · ${reason(locale, item, now)}`,
  }));
}
