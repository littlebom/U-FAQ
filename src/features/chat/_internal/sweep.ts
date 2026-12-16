import "server-only";
import { logger } from "@/shared/lib/infra/logger";
import { defineSchedule } from "@/shared/lib/infra/queue/define-queue";
import { SWEEP_CHAT_EVERY_MS } from "./constants";
import { sweepOldConversations } from "./retention";

async function run(): Promise<void> {
  const deleted = await sweepOldConversations();
  if (deleted > 0) logger.info("sweep-chat-conversations", { component: "chat", deleted });
}

const sweep = defineSchedule({
  name: "sweep-chat-conversations",
  everyMs: SWEEP_CHAT_EVERY_MS,
  tickJobId: "sweep-chat-conversations",
  keep: 10,
  shutdownName: "chat-sweep",
  component: "chat",
  label: "sweep-chat-conversations",
  run,
});

/** Once a day, plus one run now: what expired while the worker was down is removed at start (spec 3 §10). */
export function startChatSweep(): void {
  sweep.start();
  void run().catch((err: unknown) => logger.error("sweep-chat-conversations failed", { component: "chat", err: err instanceof Error ? err.name : typeof err }));
}
