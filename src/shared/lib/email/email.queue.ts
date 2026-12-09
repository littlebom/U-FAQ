import type { Locale } from "@/shared/lib/i18n/config";
import { logger } from "@/shared/lib/infra/logger";
import { defineQueue } from "@/shared/lib/infra/queue/define-queue";
import { sendMail } from "./mailer";
import { renderEmail, type EmailSpec } from "./templates";

export type SendEmailJob = EmailSpec & { to: string; locale: Locale };

const errMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));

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
  const rendered = renderEmail(job, job.locale);
  await sendMail({ to: job.to, ...rendered });
}

/** Queue one email. The recipient address is never logged. */
export async function enqueueEmail(job: SendEmailJob): Promise<void> {
  await emailQueue.enqueue(job, {
    jobName: job.template,
    inline: {
      run: () => processEmailJob(job),
      onError: (err) => logger.error("send-email failed", { component: "email", template: job.template, err: errMessage(err) }),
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
        err: err.message,
      }),
    logs: {
      noRedis: ["email worker not started: REDIS_URL is not set"],
      started: ["email worker started"],
    },
  });
}
