import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileText } from "lucide-react";
import { requireStaffPage } from "@/features/auth/server";
import { QuestionDesk, QuestionStatusChip, QuestionTimeline } from "@/features/questions";
import { getDeskQuestion, listAssignees } from "@/features/questions/server";
import { FOCUS_RING } from "@/shared/components/ui";
import { getCookieLocale } from "@/shared/lib/i18n/server";
import { makeT } from "@/shared/lib/i18n/translate";
import { AppError } from "@/shared/lib/utils/errors";

type Props = { params: Promise<{ id: string }> };

const CARD = "rounded-[16px] border border-line bg-surface px-6 py-6 shadow-[var(--shadow-float)]";

const sizeOf = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

/**
 * One question at the desk (spec 2 §7–§9): what the asker sent, the panels this viewer may act on, and the history.
 * A question the viewer may not see is the same 404 as one that does not exist.
 */
export default async function AdminQuestionPage({ params }: Props) {
  const { id } = await params;
  const user = await requireStaffPage(`/admin/questions/${id}`);
  const locale = await getCookieLocale();
  const t = makeT(locale);

  let question;
  try {
    question = await getDeskQuestion(user, id);
  } catch (error) {
    if (error instanceof AppError && error.statusCode === 404) notFound();
    throw error;
  }
  const assignees = question.can.assign ? await listAssignees(user) : [];
  const when = new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" });

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Link href="/admin/questions" className={`inline-flex items-center gap-1.5 self-start text-body font-semibold text-ink-2 hover:text-ink ${FOCUS_RING}`}>
          <ArrowLeft className="size-4" aria-hidden />
          {t("desk.back")}
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-title font-bold">{t("desk.q.title", { number: question.number })}</h1>
          <QuestionStatusChip status={question.status} label={t(`desk.status.${question.status}`)} />
        </div>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-5">
          <section className={CARD} aria-labelledby="desk-question-title" data-testid="desk-question">
            <h2 id="desk-question-title" lang={question.locale} className="text-card font-bold text-ink [overflow-wrap:anywhere]">
              {question.title}
            </h2>
            {question.verifiedAt === null ? (
              <p className="mt-2">
                <span className="st off" data-testid="desk-unverified">
                  {t("desk.q.unverified")}
                </span>
              </p>
            ) : null}
            <dl className="mt-4 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-body">
              <dt className="text-ink-2">{t("desk.q.asker")}</dt>
              <dd className="[overflow-wrap:anywhere]">
                {question.askerName}
                <br />
                <span className="text-ink-2 [overflow-wrap:anywhere]">{question.askerEmail}</span>
              </dd>
              <dt className="text-ink-2">{t("desk.q.asked")}</dt>
              <dd>{when.format(new Date(question.createdAt))}</dd>
              <dt className="text-ink-2">{t("desk.q.category")}</dt>
              <dd className={question.categoryName ? undefined : "muted"}>{question.categoryName ?? t("desk.noCategory")}</dd>
              <dt className="text-ink-2">{t("desk.q.assignee")}</dt>
              <dd className={question.assignedTo ? undefined : "muted"}>{question.assignedTo?.name ?? t("desk.noAssignee")}</dd>
              <dt className="text-ink-2">{t("desk.q.language")}</dt>
              <dd>{t(`art.tab.${question.locale}`)}</dd>
            </dl>

            <h3 className="mt-5 text-body font-semibold">{t("desk.q.body")}</h3>
            {/* Plain text, as it was typed: never interpreted as HTML (spec 2 §11). */}
            <p lang={question.locale} className="mt-1 whitespace-pre-wrap text-reading text-ink [overflow-wrap:anywhere]" data-testid="desk-question-body">
              {question.body}
            </p>

            {question.attachments.length > 0 ? (
              <>
                <h3 className="mt-5 text-body font-semibold">{t("desk.q.files")}</h3>
                <ul className="mt-2 flex flex-col gap-1.5" data-testid="desk-files">
                  {question.attachments.map((file) => (
                    <li key={file.id} className="flex items-center gap-2 text-body">
                      <FileText aria-hidden className="size-4 shrink-0 text-ink-2" />
                      <a
                        href={`/api/v1/admin/questions/${question.id}/attachments/${file.id}`}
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

            <p className="mt-5 text-note text-ink-muted">{t("desk.q.privacy")}</p>
          </section>

          {/* Not keyed: it stays mounted across refreshes, so its messages and the typed answer survive them. */}
          <QuestionDesk
            question={question}
            assignees={assignees}
            me={{ id: user.id }}
            answeredAtText={question.answeredAt ? when.format(new Date(question.answeredAt)) : null}
          />
        </div>

        <QuestionTimeline events={question.events} locale={locale} />
      </div>
    </section>
  );
}
