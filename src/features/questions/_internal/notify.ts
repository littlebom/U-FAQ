import "server-only";
import { getSettings, siteNameOf } from "@/features/settings/server";
import { enqueueEmail } from "@/shared/lib/email/email.queue";
import { asLocale, type Locale } from "@/shared/lib/i18n/config";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";
import { UNVERIFIED_DAYS } from "./constants";

const appUrl = () => (process.env.APP_URL ?? "").replace(/\/$/, "");

/** The asker's own link to a question (`ref` from question-link.ts). */
export const askerUrl = (locale: Locale, ref: string) => `${appUrl()}/${locale}/questions/${ref}`;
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

/**
 * A question became OPEN: the asker gets `question-received`, the desk gets `question-new` (no asker data in it).
 * Never throws: the question is stored, and an email that could not be queued is logged with the question id only.
 */
export async function notifyQuestionOpen(question: Notified, ref: string): Promise<void> {
  try {
    const settings = await getSettings();
    const jobs = [
      enqueueEmail({
        to: question.askerEmail,
        locale: question.locale,
        template: "question-received",
        vars: { siteName: siteNameOf(settings, question.locale), number: question.number, title: question.title, url: askerUrl(question.locale, ref) },
      }),
      ...(await deskRecipients()).map((person) =>
        enqueueEmail({
          to: person.email,
          locale: person.locale,
          template: "question-new",
          vars: { siteName: siteNameOf(settings, person.locale), number: question.number, title: question.title, url: deskUrl(question.id) },
        }),
      ),
    ];
    const failed = (await Promise.allSettled(jobs)).filter((result) => result.status === "rejected").length;
    if (failed > 0) logger.error("question emails not queued", { component: "questions", questionId: question.id, failed });
  } catch (err) {
    logger.error("question emails not queued", { component: "questions", questionId: question.id, err: err instanceof Error ? err.name : typeof err });
  }
}
