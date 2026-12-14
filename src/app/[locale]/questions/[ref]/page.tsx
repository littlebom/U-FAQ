import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { FileText } from "lucide-react";
import { requestClientIp } from "@/features/auth/client-ip";
import { VerifyButton } from "@/features/questions";
import { checkLinkLimit, getAskerQuestion, questionIdOfRef } from "@/features/questions/server";
import { getSettings, siteNameOf } from "@/features/settings/server";
import { PortalFooter } from "@/shared/components/portal-footer";
import { PortalHeader } from "@/shared/components/portal-header";
import { FOCUS_RING } from "@/shared/components/ui";
import { isLocale } from "@/shared/lib/i18n/config";
import { makeT, translate } from "@/shared/lib/i18n/translate";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string; ref: string }> };

const CARD = "rounded-[16px] border border-line bg-surface px-6 py-6 shadow-[var(--shadow-float)]";
const TONE: Record<string, string> = { PENDING_VERIFY: "st warn", RECEIVED: "st info", ANSWERED: "st ok", CLOSED: "st off" };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  // Never the question's own title: a page title ends up in history and in shared screens.
  return {
    title: `${translate(locale, "qtrack.title")} | ${siteNameOf(await getSettings(), locale)}`,
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}

const sizeOf = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

/**
 * /[locale]/questions/<id>.<signature> (spec 2 §6): the asker's own page of one question. One link confirms the
 * address (with a click) and then shows the status and the answer. A wrong link and a deleted question look the same.
 */
export default async function QuestionLinkPage({ params }: Props) {
  const { locale, ref } = await params;
  if (!isLocale(locale)) notFound();
  // Decoded once: a malformed escape (`%E0%A4%A`) is a wrong link, so the same 404 as any other.
  let decoded: string;
  try {
    decoded = decodeURIComponent(ref);
  } catch {
    notFound();
  }
  const t = makeT(locale);
  const settings = await getSettings();
  const limit = await checkLinkLimit(requestClientIp(await headers()));
  const id = limit.allowed ? questionIdOfRef(decoded) : null;
  const question = id ? await getAskerQuestion(id) : null;
  if (limit.allowed && !question) notFound();
  const date = new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Bangkok" });

  return (
    <>
      <PortalHeader locale={locale} />
      <main className="page pb-16">
        <div className="page-head">
          <div className="head-row">
            <h1>{t("qtrack.title")}</h1>
          </div>
        </div>
        {!question ? (
          <p role="alert" className="mt-6 font-semibold text-[var(--tone-red-ink)]" data-testid="qtrack-limited">
            {t("qtrack.limited")}
          </p>
        ) : (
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
              <p className="mt-1 text-note text-ink-muted">{t("qtrack.asked", { date: date.format(new Date(question.createdAt)) })}</p>
              {question.status === "PENDING_VERIFY" ? (
                <div className="mt-5 flex flex-col gap-4">
                  <p className="text-body text-ink-2">{t("qtrack.verify.body")}</p>
                  <VerifyButton questionRef={decoded} />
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
                          <a
                            href={`/api/v1/public/questions/${encodeURIComponent(decoded)}/attachments/${encodeURIComponent(file.id)}`}
                            className={`min-w-0 font-semibold text-brand-ink [overflow-wrap:anywhere] hover:underline ${FOCUS_RING}`}
                          >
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
                {question.answeredAt ? <p className="mt-1 text-note text-ink-muted">{t("qtrack.answered", { date: date.format(new Date(question.answeredAt)) })}</p> : null}
                {/* Sanitized in getAskerQuestion on the way out (spec 2 §11). */}
                <div className="article-content mt-4" data-testid="qtrack-answer-body" dangerouslySetInnerHTML={{ __html: question.answerHtml }} />
              </section>
            ) : null}

            {question.status === "RECEIVED" ? <p className="text-note text-ink-muted">{t("qtrack.keep")}</p> : null}
          </div>
        )}
      </main>
      <PortalFooter locale={locale} contactEmail={settings.contactEmail} />
    </>
  );
}
