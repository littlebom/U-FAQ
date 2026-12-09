import "server-only";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";
import type { AiUsageEntry } from "./metered";

/** One ai_usage row. Logged and swallowed on failure: counting must never break search or indexing. */
export async function recordAiUsage(entry: AiUsageEntry): Promise<void> {
  try {
    await prisma.aiUsage.create({ data: entry });
  } catch (err) {
    logger.warn("AI usage not recorded", { component: "ai", feature: entry.feature, err: err instanceof Error ? err.message : String(err) });
  }
}
