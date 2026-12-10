import Link from "next/link";
import { Sparkles } from "lucide-react";
import { InitialsAvatar } from "@/shared/components/initials-avatar";
import { FOCUS_RING } from "@/shared/components/ui";
import type { Locale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";
import { relativeTime } from "../_internal/format";
import type { RecentEdit } from "../_internal/types";
import { Card, CARD_LINK, EMPTY } from "./card";

/** "แก้ไขล่าสุด": the articles written to last, who saved them (a display name, never an email) and how long ago. */
export function RecentCard({ items, locale, now }: { items: RecentEdit[]; locale: Locale; now: Date }) {
  const t = makeT(locale);

  return (
    <Card
      id="dash-recent"
      title={t("dash.recent.title")}
      aside={
        <Link href="/admin/articles" className={CARD_LINK}>
          {t("dash.recent.all")}
        </Link>
      }
    >
      {items.length === 0 ? (
        <p className={EMPTY} data-testid="dash-recent-empty">
          {t("dash.recent.empty")}
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-line border-t border-line">
          {items.map((item) => (
            <li key={item.articleId} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-4" data-testid="dash-recent-row">
              <div className="min-w-0 flex-1">
                <Link href={`/admin/articles/${item.articleId}`} className={`font-semibold text-ink hover:underline ${FOCUS_RING}`}>
                  {item.title}
                </Link>
                <p className="text-[13px] text-ink-muted">
                  {item.categoryName ?? t("art.noCategory")} · {item.locales.map((language) => t(`dash.lang.${language}`)).join(", ")}
                </p>
              </div>
              <div className="flex items-center justify-between gap-4 sm:w-[320px] sm:shrink-0">
                <span className="flex min-w-0 items-center gap-2 text-[13.5px] text-ink-2">
                  {item.byAi ? (
                    <>
                      <Sparkles className="size-4 shrink-0 text-brand-ink" aria-hidden />
                      {t("dash.recent.ai")}
                    </>
                  ) : item.editorName ? (
                    <>
                      <InitialsAvatar name={item.editorName} size="sm" />
                      <span className="truncate">{item.editorName}</span>
                    </>
                  ) : (
                    t("dash.recent.unknown")
                  )}
                </span>
                <time dateTime={item.updatedAt} className="shrink-0 text-[13px] text-ink-muted">
                  {relativeTime(locale, item.updatedAt, now)}
                </time>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
