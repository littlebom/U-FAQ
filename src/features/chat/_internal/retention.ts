import "server-only";
import { prisma } from "@/shared/lib/infra/prisma";
import { RETENTION_DAYS } from "./constants";

/**
 * Spec 3 §10: delete every conversation whose last message is older than 90 days. Turns and their sources go with it
 * by the foreign keys. Returns how many conversations were deleted.
 */
export async function sweepOldConversations(now: Date = new Date()): Promise<number> {
  const before = new Date(now.getTime() - RETENTION_DAYS * 24 * 60 * 60_000);
  const { count } = await prisma.chatConversation.deleteMany({ where: { lastMessageAt: { lt: before } } });
  return count;
}
