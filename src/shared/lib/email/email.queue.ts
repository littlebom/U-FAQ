import type { DefaultJobOptions } from "bullmq";
import { z } from "zod";
import type { Locale } from "@/shared/lib/i18n/config";
import { logger } from "@/shared/lib/infra/logger";
import { defineQueue } from "@/shared/lib/infra/queue/define-queue";
import { sendMail } from "./mailer";
import { renderEmail, type EmailSpec } from "./templates";

/** `questionId`: the email is the answer (or the closing notice) owed to that question's asker; its outcome is reported. */
export type SendEmailJob = EmailSpec & { to: string; locale: Locale; questionId?: string };

export type EmailOutcome = "sent" | "failed";
type OutcomeHandler = (job: SendEmailJob, outcome: EmailOutcome) => Promise<void> | void;

const recipient = z.email();

/**
 * What to log about a failed send. Never the message: nodemailer's rejection text usually echoes the recipient address.
 * Only the error's name and its `code` / `responseCode` (SMTP status) when present.
 */
const errFields = (err: unknown): Record<string, unknown> => {
  if (!(err instanceof Error)) return { err: typeof err };
  const { code, responseCode } = err as { code?: unknown; responseCode?: unknown };
  return { err: err.name, ...(code !== undefined ? { code } : {}), ...(responseCode !== undefined ? { responseCode } : {}) };
};

/**
 * A job holds the recipient's address, and for a sign-in email the link itself. A finished job is removed at once; a
 * failed one is kept for debugging for an hour at most. BullMQ removes aged jobs when a later job fails (it has no
 * timer), so failed jobs are also capped at 100.
 */
export const EMAIL_JOB_OPTIONS: DefaultJobOptions = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5_000 },
  removeOnComplete: true,
  removeOnFail: { age: 3600, count: 100 },
};

const emailQueue = defineQueue<SendEmailJob>({ name: "send-email", defaultJobOptions: EMAIL_JOB_OPTIONS });

let outcomeHandler: OutcomeHandler | null = null;

/**
 * One listener for the final outcome of jobs that carry a `questionId` (spec 2 §10). The questions feature registers
 * it, in the web process and in the worker; shared code never imports a feature. Jobs without a `questionId` are
 * never reported, so every other email behaves as before.
 */
export function setEmailOutcomeHandler(handler: OutcomeHandler | null): void {
  outcomeHandler = handler;
}

/** Report one outcome. Never throws: the email was sent or was not, whatever the listener does with the news. */
export async function reportEmailOutcome(job: SendEmailJob, outcome: EmailOutcome): Promise<void> {
  if (!job.questionId || !outcomeHandler) return;
  try {
    await outcomeHandler(job, outcome);
  } catch (err) {
    logger.error("email outcome not recorded", { component: "email", template: job.template, questionId: job.questionId, err: err instanceof Error ? err.name : typeof err });
  }
}

/**
 * BullMQ calls `failed` after every attempt; only the last one is final. A job can also end before its last attempt
 * (stalled more often than BullMQ allows, or thrown as UnrecoverableError): this says "not final" for it, so its
 * outcome is never reported and the question's email stays PENDING. The questions feature covers that case: a PENDING
 * older than EMAIL_PENDING_STALE_MS is offered for sending again at the desk.
 */
export function isFinalFailure(job: { attemptsMade: number; opts: { attempts?: number } } | undefined): boolean {
  return job !== undefined && job.attemptsMade >= (job.opts.attempts ?? 1);
}

/** Render and send. Throws on failure so BullMQ retries. Safe to repeat: the worst case is a duplicate message. */
export async function processEmailJob(job: SendEmailJob): Promise<void> {
  // one plain address only: nodemailer would treat "a@x.com, b@y.com" as two recipients
  const to = recipient.parse(job.to);
  const rendered = renderEmail(job, job.locale);
  await sendMail({ to, ...rendered });
}

/** Queue one email. The recipient address is never logged. */
export async function enqueueEmail(job: SendEmailJob): Promise<void> {
  await emailQueue.enqueue(job, {
    jobName: job.template,
    inline: {
      run: async () => {
        await processEmailJob(job);
        await reportEmailOutcome(job, "sent");
      },
      onError: (err) => {
        logger.error("send-email failed", { component: "email", template: job.template, ...errFields(err) });
        void reportEmailOutcome(job, "failed");
      },
    },
  });
}

/** The worker's `failed` listener: every attempt is logged; only the final one is reported. */
export async function onEmailJobFailed(job: { data: SendEmailJob; attemptsMade: number; opts: { attempts?: number } } | undefined, err: Error): Promise<void> {
  logger.error("send-email failed", {
    component: "email",
    template: job?.data.template,
    attempt: job?.attemptsMade,
    ...errFields(err),
  });
  if (job && isFinalFailure(job)) await reportEmailOutcome(job.data, "failed");
}

/** The worker's `completed` listener. */
export const onEmailJobCompleted = (job: { data: SendEmailJob }): Promise<void> => reportEmailOutcome(job.data, "sent");

export function startEmailWorker(): void {
  emailQueue.startWorker({
    shutdownName: "email-worker",
    options: { concurrency: 5 },
    process: (job) => processEmailJob(job.data),
    onFailed: (job, err) => void onEmailJobFailed(job, err),
    onCompleted: onEmailJobCompleted,
    logs: {
      noRedis: ["email worker not started: REDIS_URL is not set"],
      started: ["email worker started"],
    },
  });
}
