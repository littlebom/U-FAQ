import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";
import { defineQueue } from "@/shared/lib/infra/queue/define-queue";
import { MAGIC_LINK_MINUTES, deliverMagicLink } from "./magic-link-mail";
import { magicLinkAllowed } from "./policies";

/** A requested sign-in link. Holds a live token: never log it. */
export interface MagicLinkJob {
  email: string;
  url: string;
}

const errFields = (err: unknown): Record<string, unknown> => ({ err: err instanceof Error ? err.name : typeof err });

/** failed jobs (they hold `{ email, url }`) live no longer than the link they carry */
const KEEP_SECONDS = MAGIC_LINK_MINUTES * 60;

const magicLinkQueue = defineQueue<MagicLinkJob>({
  name: "auth-magic-link",
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: "exponential", delay: 5_000 },
    // the job data carries a sign-in token: drop completed jobs at once, and keep failed ones (for debugging) no longer than
    // a link lives. BullMQ evicts aged jobs when a later job of the same kind finishes (no timer), so they are also capped at 50.
    removeOnComplete: true,
    removeOnFail: { age: KEEP_SECONDS, count: 50 },
  },
});

/**
 * The worker side (spec §5): decide whether this address may get a link, and if so queue the email.
 * The request path never looks the address up, so every address gets the same answer in the same time.
 */
export async function processMagicLinkJob({ email, url }: MagicLinkJob): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { email: email.toLowerCase() },
    select: { role: true, isActive: true },
  });
  if (!magicLinkAllowed(user)) {
    logger.info("magic link not sent: the account is not eligible", { component: "auth" });
    return;
  }
  await deliverMagicLink({ email, url });
}

/** Queue one link request, for every address alike. Throws QueueUnavailableError when Redis is down. */
export async function enqueueMagicLink(job: MagicLinkJob): Promise<void> {
  await magicLinkQueue.enqueue(job, {
    jobName: "magic-link",
    inline: {
      run: () => processMagicLinkJob(job),
      onError: (err) => logger.error("magic link job failed", { component: "auth", ...errFields(err) }),
    },
  });
}

export function startMagicLinkWorker(): void {
  magicLinkQueue.startWorker({
    shutdownName: "auth-magic-link-worker",
    options: { concurrency: 5 },
    process: (job) => processMagicLinkJob(job.data),
    onFailed: (job, err) =>
      logger.error("magic link job failed", { component: "auth", attempt: job?.attemptsMade, ...errFields(err) }),
    logs: {
      noRedis: ["magic link worker not started: REDIS_URL is not set"],
      started: ["magic link worker started"],
    },
  });
}
