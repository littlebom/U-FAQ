import Link from "next/link";
import { FOCUS_RING } from "@/shared/components/ui";
import type { Locale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";
import type { MyQuestionRow } from "../../_internal/account.service";
import { TONE } from "./asker-question-view";

/**
 * The account page's "Recent questions": the newest of the account's questions, each a link to its page with the status
 * chip "คำถามของฉัน" shows and the day it was sent (Bangkok time). With none, a line and, while asking is open, a link
 * to the ask page.
 */
export function RecentQuestions({ rows, locale, askAllowed }: { rows: MyQuestionRow[]; locale: Locale; askAllowed: boolean }) {
  const t = makeT(locale);
  if (rows.length === 0) {
    return (
      <div className="flex flex-col gap-1 text-body text-ink-2" data-testid="account-questions-empty">
        <p>{t("myq.empty")}</p>
        {askAllowed ? (
          <p>
            <Link href={`/${locale}/ask`} className={`font-semibold text-brand-ink hover:underline ${FOCUS_RING}`}>
              {t("myq.ask")}
            </Link>
          </p>
        ) : null}
      </div>
    );
  }
  const date = new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-GB", { dateStyle: "medium", timeZone: "Asia/Bangkok" });
  return (
    <ul className="flex flex-col divide-y divide-line" data-testid="account-recent-questions">
      {rows.map((row) => (
        <li key={row.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-3 first:pt-0 last:pb-0">
          <Link
            href={`/${locale}/account/questions/${row.id}`}
            lang={row.locale}
            className={`min-w-0 flex-1 basis-60 text-body font-semibold text-brand-ink [overflow-wrap:anywhere] hover:underline ${FOCUS_RING}`}
          >
            {row.title}
          </Link>
          <span className="flex shrink-0 items-center gap-3">
            <span className={TONE[row.status]}>{t(`qtrack.status.${row.status}`)}</span>
            <span className="text-note text-ink-muted">{date.format(new Date(row.createdAt))}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
