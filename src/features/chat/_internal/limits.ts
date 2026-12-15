import "server-only";
import { prisma } from "@/shared/lib/infra/prisma";
import { hitRateLimit, type RateLimitResult } from "@/shared/lib/infra/rate-limit";
import { CHAT_LIMITS } from "./constants";

/**
 * Spec 3 §7: questions per hour, per account for a signed-in person and per client IP otherwise; requests without a
 * trustworthy IP share one key (stricter, not looser). Strict: when the counter cannot be reached the answer is
 * `unavailable`, because every question costs money.
 */
export function checkChatLimit(caller: { userId: string | null; ip: string | null }): Promise<RateLimitResult> {
  if (caller.userId) return hitRateLimit({ key: `chat:user:${caller.userId}`, ...CHAT_LIMITS.perUser, onUnavailable: "deny" });
  return hitRateLimit({ key: caller.ip ? `chat:ip:${caller.ip}` : "chat:no-trusted-ip", ...CHAT_LIMITS.perIp, onUnavailable: "deny" });
}

/**
 * Questions asked since midnight in Bangkok, whatever came of them. Database sessions run in UTC, so the day is cut
 * with AT TIME ZONE on purpose (as the dashboard's usage query does).
 */
export async function turnsToday(): Promise<number> {
  const rows = await prisma.$queryRaw<Array<{ n: number }>>`
    SELECT count(*)::int AS n
    FROM chat_turns
    WHERE created_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Bangkok') AT TIME ZONE 'Asia/Bangkok'`;
  return rows[0]?.n ?? 0;
}
