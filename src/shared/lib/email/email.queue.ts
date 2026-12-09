import { z } from "zod";
import type { Locale } from "@/shared/lib/i18n/config";
import { logger } from "@/shared/lib/infra/logger";
import { defineQueue } from "@/shared/lib/infra/queue/define-queue";
import { sendMail } from "./mailer";
import { renderEmail, type EmailSpec } from "./templates";

export type SendEmailJob = EmailSpec & { to: string; locale: Locale };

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

const emailQueue = defineQueue<SendEmailJob>({
  name: "send-email",
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: "exponential", delay: 5_000 },
    removeOnComplete: 100,
    removeOnFail: 500,
  },
});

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
      run: () => processEmailJob(job),
      onError: (err) => logger.error("send-email failed", { component: "email", template: job.template, ...errFields(err) }),
    },
  });
}

export function startEmailWorker(): void {
  emailQueue.startWorker({
    shutdownName: "email-worker",
    options: { concurrency: 5 },
    process: (job) => processEmailJob(job.data),
    onFailed: (job, err) =>
      logger.error("send-email failed", {
        component: "email",
        template: job?.data.template,
        attempt: job?.attemptsMade,
        ...errFields(err),
      }),
    logs: {
      noRedis: ["email worker not started: REDIS_URL is not set"],
      started: ["email worker started"],
    },
  });
}
