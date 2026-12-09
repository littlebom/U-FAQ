import type { Locale } from "@/shared/lib/i18n/config";
import { translate } from "@/shared/lib/i18n/translate";
import { articlePath } from "./paths";
import type { ArticleType, PublicArticleLink } from "./types";

const TYPE_ORDER: ArticleType[] = ["FAQ", "GUIDE"];

/** The articles of a category page in two groups, FAQ first; a group without articles is left out. */
export function groupByType(links: PublicArticleLink[]): Array<{ type: ArticleType; items: PublicArticleLink[] }> {
  return TYPE_ORDER.map((type) => ({ type, items: links.filter((link) => link.type === type) })).filter((group) => group.items.length > 0);
}

/** `alternates.languages` for an article page: only when both languages are published (spec §6). */
export function hreflangPaths(alternates: Partial<Record<Locale, string>>): Record<string, string> | null {
  if (!alternates.th || !alternates.en) return null;
  const th = articlePath("th", alternates.th);
  return { th, en: articlePath("en", alternates.en), "x-default": th };
}

/** "1 article", "3 articles" (Thai has one form; the English texts differ only in the plural). */
export function articleCount(locale: Locale, count: number): string {
  return translate(locale, count === 1 ? "portal.countOne" : "portal.count", { count });
}
