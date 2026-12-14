import Link from "next/link";
import { MessageCircleQuestion } from "lucide-react";
import { getQuestionSettings } from "@/features/settings/server";
import { BTN_PRIMARY, FOCUS_RING } from "@/shared/components/ui";
import type { Locale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";

/**
 * The way into the ask page (spec 2 §6): a band for the home and the article page, a line for the search page.
 * Renders nothing while questions are closed.
 */
export async function AskEntry({ locale, variant }: { locale: Locale; variant: "band" | "inline" }) {
  if ((await getQuestionSettings()).questionMode === "CLOSED") return null;
  const t = makeT(locale);
  const href = `/${locale}/ask`;
  if (variant === "inline") {
    return (
      <p className="mt-6 text-body text-ink-2" data-testid="ask-entry">
        {t("ask.entry.title")}{" "}
        <Link href={href} className={`font-semibold text-brand-ink hover:underline ${FOCUS_RING}`}>
          {t("ask.entry")}
        </Link>
      </p>
    );
  }
  return (
    <section
      aria-labelledby="ask-entry-title"
      data-testid="ask-entry"
      className="mt-12 flex flex-col gap-5 rounded-[16px] border border-line bg-[color-mix(in_srgb,var(--brand)_8%,var(--isl-surface))] p-6 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-4">
        <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-[14px] bg-surface text-ink shadow-[var(--shadow-float)]">
          <MessageCircleQuestion className="size-6" />
        </span>
        <div>
          <h2 id="ask-entry-title" className="text-card font-bold text-ink">
            {t("ask.entry.title")}
          </h2>
          <p className="mt-1 text-body text-ink-2">{t("ask.entry.body")}</p>
        </div>
      </div>
      <Link href={href} className={`${BTN_PRIMARY} shrink-0`}>
        {t("ask.entry")}
      </Link>
    </section>
  );
}
