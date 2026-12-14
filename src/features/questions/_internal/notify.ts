import "server-only";
import { sanitizeHtml, toPlainText } from "@/features/articles/draft";
import { getSettings, siteNameOf } from "@/features/settings/server";
import { enqueueEmail } from "@/shared/lib/email/email.queue";
import { asLocale, type Locale } from "@/shared/lib/i18n/config";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";
import { absoluteLinks } from "./absolute-links";
import { UNVERIFIED_DAYS } from "./constants";

const appUrl = () => (process.env.APP_URL ?? "").replace(/\/$/, "");

/** The asker's own link to a question (`ref` from question-link.ts). */
export const askerUrl = (locale: Locale, ref: string) => `${appUrl()}/${locale}/questions/${ref}`;
/** The account page of a question, for an asker whose question is bound to their account (plan 2D). */
export const accountQuestionUrl = (locale: Locale, id: string) => `${appUrl()}/${locale}/account/questions/${id}`;
/** The desk page of a question (plan 2C). */
export const deskUrl = (id: string) => `${appUrl()}/admin/questions/${id}`;

/**
 * Who hears about a question that waits for a supervisor (spec 2 §10): every active SUPERVISOR, or every active ADMIN
 * when there is none.
 */
export async function deskRecipients(): Promise<Array<{ email: string; locale: Locale }>> {
  const select = { email: true, locale: true } as const;
  const supervisors = await prisma.user.findMany({ where: { role: "SUPERVISOR", isActive: true }, select });
  const rows = supervisors.length > 0 ? supervisors : await prisma.user.findMany({ where: { role: "ADMIN", isActive: true }, select });
  return rows.map((row) => ({ email: row.email, locale: asLocale(row.locale) }));
}

interface Notified {
  id: string;
  number: number;
  title: string;
  locale: Locale;
  askerEmail: string;
}

/** The confirmation email of an anonymous question. Throws when it cannot be queued: the caller undoes the question. */
export async function sendVerifyEmail(question: Notified, ref: string): Promise<void> {
  const siteName = siteNameOf(await getSettings(), question.locale);
  await enqueueEmail({
    to: question.askerEmail,
    locale: question.locale,
    template: "question-verify",
    vars: { siteName, title: question.title, url: askerUrl(question.locale, ref), days: UNVERIFIED_DAYS },
  });
}

const errName = (err: unknown) => (err instanceof Error ? err.name : typeof err);

/** Tell the desk (supervisors, else admins) about a question with one of the two desk templates. Never throws. */
export async function notifyDesk(template: "question-new" | "question-review", question: { id: string; number: number; title: string }): Promise<void> {
  try {
    const settings = await getSettings();
    const jobs = (await deskRecipients()).map((person) =>
      enqueueEmail({
        to: person.email,
        locale: person.locale,
        template,
        vars: { siteName: siteNameOf(settings, person.locale), number: question.number, title: question.title, url: deskUrl(question.id) },
      }),
    );
    const failed = (await Promise.allSettled(jobs)).filter((result) => result.status === "rejected").length;
    if (failed > 0) logger.error("question emails not queued", { component: "questions", questionId: question.id, failed });
  } catch (err) {
    logger.error("question emails not queued", { component: "questions", questionId: question.id, err: errName(err) });
  }
}

/**
 * A question became OPEN: the asker gets `question-received` linking to `url` (the signed link, or the account page of a
 * question bound to an account), the desk gets `question-new` (no asker data in it). Never throws: the question is stored, and an email that could not be queued is logged with the question id only.
 */
export async function notifyQuestionOpen(question: Notified, url: string): Promise<void> {
  const desk = notifyDesk("question-new", question);
  try {
    const settings = await getSettings();
    await enqueueEmail({
      to: question.askerEmail,
      locale: question.locale,
      template: "question-received",
      vars: { siteName: siteNameOf(settings, question.locale), number: question.number, title: question.title, url },
    });
  } catch (err) {
    logger.error("question emails not queued", { component: "questions", questionId: question.id, err: errName(err) });
  }
  await desk;
}

/**
 * `question-assigned` to the new assignee (also after a return, with the note). Never throws. Not sent to
 * `skipUserId` (who assigned to themself).
 */
export async function notifyAssignee(
  question: { id: string; number: number; title: string },
  assigneeId: string,
  note: string | null,
  skipUserId: string | null,
): Promise<void> {
  if (assigneeId === skipUserId) return;
  try {
    const assignee = await prisma.user.findUnique({ where: { id: assigneeId }, select: { email: true, locale: true } });
    if (!assignee) return;
    const locale = asLocale(assignee.locale);
    await enqueueEmail({
      to: assignee.email,
      locale,
      template: "question-assigned",
      vars: { siteName: siteNameOf(await getSettings(), locale), number: question.number, title: question.title, url: deskUrl(question.id), note },
    });
  } catch (err) {
    logger.error("question emails not queued", { component: "questions", questionId: question.id, err: errName(err) });
  }
}

/**
 * The email owed to the asker: the answer, or the closing notice. Throws when it cannot be queued (the caller marks
 * the question FAILED). Carries `questionId`, so the queue reports its outcome.
 */
export async function sendAskerResult(
  question: {
    id: string;
    number: number;
    title: string;
    locale: Locale;
    askerEmail: string;
    status: "ANSWERED" | "CLOSED";
    answerHtml: string | null;
    closedNote: string | null;
  },
  ref: string,
): Promise<void> {
  const siteName = siteNameOf(await getSettings(), question.locale);
  const common = { siteName, number: question.number, title: question.title, url: askerUrl(question.locale, ref) };
  const base = { to: question.askerEmail, locale: question.locale, questionId: question.id };
  if (question.status === "ANSWERED") {
    // Sanitized first; then the answer's links into the site are made absolute, since an email has no site to be relative to.
    const answerHtml = absoluteLinks(sanitizeHtml(question.answerHtml ?? ""), appUrl());
    await enqueueEmail({ ...base, template: "question-answered", vars: { ...common, answerHtml, answerText: toPlainText(answerHtml) } });
    return;
  }
  await enqueueEmail({ ...base, template: "question-closed", vars: { ...common, note: question.closedNote } });
}
