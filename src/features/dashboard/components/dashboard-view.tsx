import type { ReactNode } from "react";
import Link from "next/link";
import { FolderPlus, PenLine } from "lucide-react";
import { BTN_PRIMARY, FOCUS_RING } from "@/shared/components/ui";
import type { Locale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";
import { longDate, wholeNumber } from "../_internal/format";
import { needRows } from "../_internal/need-rows";
import { summaryKey } from "../_internal/view";
import type { DashboardData } from "../_internal/types";
import { CARD } from "./card";
import { IndexCard } from "./index-card";
import { KpiCards } from "./kpi-cards";
import { NeedsCard } from "./needs-card";
import { RecentCard } from "./recent-card";
import { TopViewedCard } from "./top-viewed-card";
import { UsageCard } from "./usage-card";
import { UsersCard } from "./users-card";

const BTN_OUTLINE = `inline-flex h-10 items-center justify-center gap-2 rounded-[12px] border border-line bg-surface px-4 text-body font-semibold text-ink hover:bg-soft ${FOCUS_RING}`;

/**
 * The /admin home (plan 1G): greeting, quick actions, figures, then the cards in the order of the approved design.
 * `questions`: the question desk's card (plan 2D decision 9), drawn by the questions feature and passed in by the page.
 * `chat`: the chatbot's card (plan 3C), drawn by the chat feature and passed in by the page.
 * `waitingQuestions`: how many questions wait for this person on the desk, also from the page, so the greeting does not
 * say "nothing needs action" above a card of waiting questions.
 */
export function DashboardView({
  data,
  locale,
  userName,
  questions,
  chat,
  waitingQuestions = 0,
}: {
  data: DashboardData;
  locale: Locale;
  userName: string;
  questions?: ReactNode;
  chat?: ReactNode;
  waitingQuestions?: number;
}) {
  const t = makeT(locale);
  const now = new Date(data.generatedAt);
  const needs = data.needs.total;
  const drafts = data.translations.aiDrafts;
  const summary = t(summaryKey(needs, drafts, waitingQuestions), {
    needs: wholeNumber(locale, needs),
    drafts: wholeNumber(locale, drafts),
    count: wholeNumber(locale, waitingQuestions),
  });

  return (
    <div className="flex flex-col gap-6" data-testid="dashboard">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-note text-ink-muted" data-testid="dash-date">
            {longDate(locale, now)}
          </p>
          <h1 className="text-title font-bold leading-tight text-ink">{t("dash.greeting", { name: userName })}</h1>
          <p className="mt-1 text-ink-2" data-testid="dash-summary">
            {summary}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/categories" className={BTN_OUTLINE}>
            <FolderPlus className="size-4" aria-hidden />
            {t("dash.action.newCategory")}
          </Link>
          <Link href="/admin/articles/new" className={BTN_PRIMARY}>
            <PenLine className="size-4" aria-hidden />
            {t("dash.action.newArticle")}
          </Link>
        </div>
      </div>

      <KpiCards data={data} locale={locale} />
      {questions}
      {chat}
      <NeedsCard
        rows={needRows(locale, data.needs.items, now)}
        counts={data.needs.counts}
        total={data.needs.total}
        countLabels={{
          all: wholeNumber(locale, data.needs.total),
          noEnglish: wholeNumber(locale, data.needs.counts.noEnglish),
          aiDraft: wholeNumber(locale, data.needs.counts.aiDraft),
          indexFailed: wholeNumber(locale, data.needs.counts.indexFailed),
        }}
      />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-6">
          <IndexCard index={data.index} translations={data.translations} locale={locale} />
          {data.users ? <UsersCard users={data.users} locale={locale} /> : null}
        </div>
        <TopViewedCard items={data.topViewed} locale={locale} />
      </div>
      <RecentCard items={data.recent} locale={locale} now={now} />
      <UsageCard usage={data.usage} locale={locale} />
    </div>
  );
}

/** Shown in place of the numbers when they could not be read. The frame stays, so every other admin page is one click away. */
export function DashboardUnavailable({ locale }: { locale: Locale }) {
  const t = makeT(locale);
  return (
    <section className={`${CARD} flex flex-col items-start gap-3 p-6`} data-testid="dashboard-unavailable">
      <h1 className="text-title font-bold text-ink">{t("dash.unavailable.title")}</h1>
      <p className="text-ink-2">{t("dash.unavailable.body")}</p>
      {/* The page is rendered on every request, so following the link reads the numbers again. */}
      <Link href="/admin" className={BTN_PRIMARY}>
        {t("dash.unavailable.retry")}
      </Link>
    </section>
  );
}
