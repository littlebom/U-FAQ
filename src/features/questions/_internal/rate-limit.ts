import { createHash } from "node:crypto";
import { hitRateLimit, type RateLimitResult } from "@/shared/lib/infra/rate-limit";
import { QUESTION_LIMITS } from "./constants";

/** Requests without a trustworthy IP share one key: stricter, not looser (as in search). */
const ipKey = (prefix: string, ip: string | null) => (ip ? `${prefix}:${ip}` : `${prefix}:no-trusted-ip`);

/** No address in a Redis key: the key carries a hash of it. */
export const askEmailLimitKey = (email: string): string => `ask-email:${createHash("sha256").update(email).digest("hex").slice(0, 32)}`;

export function checkSuggestLimit(ip: string | null): Promise<RateLimitResult> {
  return hitRateLimit({ key: ipKey("ask-suggest", ip), ...QUESTION_LIMITS.suggest });
}

/** The question-link page and its two APIs share one counter per client. */
export function checkLinkLimit(ip: string | null): Promise<RateLimitResult> {
  return hitRateLimit({ key: ipKey("ask-link", ip), ...QUESTION_LIMITS.link });
}

/**
 * Every attempt to send a question, checked before the form is read. Lenient (as suggest and link): it protects the
 * server; the strict hourly limits below protect the desk.
 */
export function checkAskAttemptLimit(ip: string | null): Promise<RateLimitResult> {
  return hitRateLimit({ key: ipKey("ask-attempt", ip), ...QUESTION_LIMITS.askAttempt });
}

/**
 * Sending a question: 5 an hour per client, 3 an hour per address (lower case). Strict: when the counter cannot be
 * reached the answer is `unavailable`, and the route answers 503 (spec 2 §11).
 */
export async function checkAskLimit(ip: string | null, email: string): Promise<RateLimitResult> {
  const byIp = await hitRateLimit({ key: ipKey("ask-ip", ip), ...QUESTION_LIMITS.askPerIp, onUnavailable: "deny" });
  if (!byIp.allowed) return byIp;
  return hitRateLimit({ key: askEmailLimitKey(email), ...QUESTION_LIMITS.askPerEmail, onUnavailable: "deny" });
}
