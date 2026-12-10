import Link from "next/link";
import { FOCUS_RING } from "@/shared/components/ui";
import type { Locale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";
import { wholeNumber } from "../_internal/format";
import type { TopArticle } from "../_internal/types";
import { Card, EMPTY } from "./card";

/** Rows shown below 640px; from there up every row shows. */
const ON_SMALL = 5;

/** "บทความยอดนิยม": the articles opened most, by the running count (there is no view history, so no period). */
export function TopViewedCard({ items, locale }: { items: TopArticle[]; locale: Locale }) {
  const t = makeT(locale);

  return (
    <Card id="dash-top" title={t("dash.top.title")} aside={<span className="text-[12.5px] text-ink-muted">{t("dash.top.sub")}</span>}>
      {items.length === 0 ? (
        <p className={EMPTY} data-testid="dash-top-empty">
          {t("dash.top.empty")}
        </p>
      ) : (
        <ol className="flex flex-col divide-y divide-line border-t border-line">
          {items.map((item, index) => (
            <li key={item.articleId} className={`items-center gap-3 py-2.5 ${index >= ON_SMALL ? "hidden sm:flex" : "flex"}`} data-testid="dash-top-row">
              <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-[7px] bg-[var(--rose)] text-[11px] font-bold text-brand-ink">
                {index + 1}
              </span>
              <span className="min-w-0 flex-1">
                <Link href={`/admin/articles/${item.articleId}`} className={`font-semibold text-ink hover:underline ${FOCUS_RING}`}>
                  {item.title}
                </Link>
                <span className="block text-[12.5px] text-ink-muted">{item.categoryName ?? t("art.noCategory")}</span>
              </span>
              <span className="shrink-0 font-bold text-ink">
                <span aria-hidden>{wholeNumber(locale, item.views)}</span>
                <span className="sr-only">{t("dash.top.views", { n: wholeNumber(locale, item.views) })}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
