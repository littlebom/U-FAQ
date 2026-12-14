import type { ReactNode } from "react";
import { FileText } from "lucide-react";
import { FOCUS_RING } from "@/shared/components/ui";
import type { Locale } from "@/shared/lib/i18n/config";
import { makeT } from "@/shared/lib/i18n/translate";
import type { AskerQuestion, AskerStatus } from "../../_internal/asker-view";

const CARD = "rounded-[16px] border border-line bg-surface px-6 py-6 shadow-[var(--shadow-float)]";

/** The chip of each status an asker sees: the question's own page and the list of "คำถามของฉัน" share it. */
export const TONE: Record<AskerStatus, string> = {
  PENDING_VERIFY: "st warn",
  RECEIVED: "st info",
  ANSWERED: "st ok",
  CLOSED: "st off",
};

const sizeOf = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

interface Props {
  question: AskerQuestion;
  locale: Locale;
  /** the download URL of one attachment: the link page and the account page have different routes */
  attachmentHref: (attachmentId: string) => string;
  /** shown under a PENDING_VERIFY question: the confirm button, on the link page and on the account page of a claimed question */
  verify?: ReactNode;
  /** shown under a RECEIVED question: the link page passes its keep-the-link line; the account page passes nothing */
  received?: ReactNode;
}

/**
 * One question as its asker sees it (spec 2 §6, plan 2D): its status, its text and files, the answer. The page of the
 * question's link and the account's page of the question both show it.
 */
export function AskerQuestionView({ question, locale, attachmentHref, verify, received }: Props) {
  const t = makeT(locale);
  const date = new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-GB", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "Asia/Bangkok",
  });

  return (
    <div className="mt-6 flex max-w-[800px] flex-col gap-5" data-testid="qtrack">
      <section className={CARD} aria-labelledby="qtrack-title">
        <div className="flex flex-wrap items-center gap-3">
          <span className={TONE[question.status]} data-testid="qtrack-status-chip">
            {t(`qtrack.status.${question.status}`)}
          </span>
          {question.status !== "PENDING_VERIFY" ? (
            <span className="text-body font-semibold text-ink" data-testid="qtrack-number">
              {t("qtrack.number", { number: question.number })}
            </span>
          ) : null}
        </div>
        <h2 id="qtrack-title" lang={question.locale} className="mt-4 text-card font-bold text-ink [overflow-wrap:anywhere]">
          {question.title}
        </h2>
        <p className="mt-1 text-note text-ink-muted">
          {t("qtrack.asked", {
            date: date.format(new Date(question.createdAt)),
          })}
        </p>
        {question.status === "PENDING_VERIFY" ? (
          <div className="mt-5 flex flex-col gap-4">
            <p className="text-body text-ink-2">{t("qtrack.verify.body")}</p>
            {verify}
          </div>
        ) : null}
        {question.status === "RECEIVED" ? <p className="mt-5 text-body text-ink-2">{t("qtrack.received.body")}</p> : null}
        {question.status === "CLOSED" ? <p className="mt-5 text-body text-ink-2">{t("qtrack.closed.body")}</p> : null}
        {question.status === "CLOSED" && question.closedNote ? (
          <>
            <h3 className="mt-4 text-body font-semibold text-ink">{t("qtrack.closed.note")}</h3>
            {/* The staff's message, as typed: text, never HTML. */}
            <p className="mt-1 whitespace-pre-wrap text-body text-ink-2 [overflow-wrap:anywhere]" data-testid="qtrack-closed-note">
              {question.closedNote}
            </p>
          </>
        ) : null}
      </section>

      {question.status !== "PENDING_VERIFY" ? (
        <section className={CARD} aria-labelledby="qtrack-question">
          <h2 id="qtrack-question" className="text-card font-bold text-ink">
            {t("qtrack.question")}
          </h2>
          {question.categoryName ? (
            <p className="mt-2 text-note text-ink-muted">
              {t("qtrack.category")}: {question.categoryName}
            </p>
          ) : null}
          {/* Plain text, as it was typed: never interpreted as HTML (spec 2 §11). */}
          <p lang={question.locale} className="mt-3 whitespace-pre-wrap text-reading text-ink [overflow-wrap:anywhere]" data-testid="qtrack-body">
            {question.body}
          </p>
          {question.attachments.length > 0 ? (
            <>
              <h3 className="mt-5 text-body font-semibold text-ink">{t("qtrack.files")}</h3>
              <ul className="mt-2 flex flex-col gap-1.5" data-testid="qtrack-files">
                {question.attachments.map((file) => (
                  <li key={file.id} className="flex items-center gap-2 text-body">
                    <FileText aria-hidden className="size-4 shrink-0 text-ink-2" />
                    <a href={attachmentHref(file.id)} className={`min-w-0 font-semibold text-brand-ink [overflow-wrap:anywhere] hover:underline ${FOCUS_RING}`}>
                      {file.fileName}
                    </a>
                    <span className="shrink-0 text-note text-ink-muted">{sizeOf(file.size)}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </section>
      ) : null}

      {question.answerHtml ? (
        <section className={CARD} aria-labelledby="qtrack-answer">
          <h2 id="qtrack-answer" className="text-card font-bold text-ink">
            {t("qtrack.answer")}
          </h2>
          {question.answeredAt ? (
            <p className="mt-1 text-note text-ink-muted">
              {t("qtrack.answered", {
                date: date.format(new Date(question.answeredAt)),
              })}
            </p>
          ) : null}
          {/* Sanitized in getAskerQuestion on the way out (spec 2 §11). */}
          <div className="article-content mt-4" data-testid="qtrack-answer-body" dangerouslySetInnerHTML={{ __html: question.answerHtml }} />
        </section>
      ) : null}

      {question.status === "RECEIVED" ? received : null}
    </div>
  );
}
