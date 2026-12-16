import Link from "next/link";
import { BTN_PRIMARY } from "@/shared/components/ui";
import type { Locale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";

/**
 * The head of "คำถามของฉัน": the title and, unless asking is closed, the button to ask a new question (beside the title
 * on a wide screen, under it on a narrow one: the row wraps), then the line under them.
 */
export function MyQuestionsHead({ locale, askAllowed }: { locale: Locale; askAllowed: boolean }) {
  const t = makeT(locale);
  return (
    <div className="page-head mt-6">
      <div className="head-row items-center">
        <h1>{t("myq.title")}</h1>
        {askAllowed ? (
          <div className="pb-3 sm:ml-auto">
            <Link href={`/${locale}/ask`} data-testid="myq-ask" className={BTN_PRIMARY}>
              {t("myq.askNew")}
            </Link>
          </div>
        ) : null}
      </div>
      <p className="sec-sub text-body">{t("myq.sub")}</p>
    </div>
  );
}

/** The empty list: a sentence only. The way to ask is the head's button, so there is one link to the ask page, not two. */
export function MyQuestionsEmpty({ locale }: { locale: Locale }) {
  return (
    <div className="flex flex-col gap-2 text-body text-ink-2" data-testid="myq-empty">
      <p>{makeT(locale)("myq.empty")}</p>
    </div>
  );
}
