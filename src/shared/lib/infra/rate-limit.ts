import { logger } from "@/shared/lib/infra/logger";
import { withTimeout } from "@/shared/lib/infra/queue/define-queue";
import { redis } from "@/shared/lib/infra/redis";

export interface RateLimitStore {
  incr(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<unknown>;
}

export type RateLimitResult = { allowed: true } | { allowed: false; retryAfterSec: number; unavailable?: true };

/** Every counter's Redis key is `<prefix><key>:<window>`: the one place the prefix is spelled. */
export const RATE_LIMIT_KEY_PREFIX = "rl:";

const STORE_TIMEOUT_MS = 500;
/** How long a caller is told to wait when the counter itself cannot be reached. */
const UNAVAILABLE_RETRY_SEC = 30;
/** One per mode: a frequent search warning must never hide the "request refused" one. */
const lastWarning: Record<"allow" | "deny", number> = { allow: 0, deny: 0 };

function unavailable(reason: string, mode: "allow" | "deny"): RateLimitResult {
  const now = Date.now();
  if (now - lastWarning[mode] > 60_000) {
    lastWarning[mode] = now;
    logger.warn(mode === "deny" ? "rate limit unavailable: request refused" : "rate limit not applied", { component: "rate-limit", reason });
  }
  return mode === "deny" ? { allowed: false, retryAfterSec: UNAVAILABLE_RETRY_SEC, unavailable: true } : { allowed: true };
}

/**
 * A fixed-window counter in Redis: `limit` hits per `windowSec` for one key, shared by every web instance (spec §8).
 * Without Redis, or when it fails or takes over 500 ms, the hit is allowed (or refused, with `onUnavailable: "deny"`) and a warning is logged at most once a minute.
 * The key is never logged (it holds a client address).
 */
export async function hitRateLimit(opts: {
  key: string;
  limit: number;
  windowSec: number;
  /** undefined: the app's Redis client · null: none */
  store?: RateLimitStore | null;
  now?: number;
  /** what to answer when Redis is absent, fails or is slow · default "allow" (search) · "deny" where a limit must hold (spec 2 §11) */
  onUnavailable?: "allow" | "deny";
}): Promise<RateLimitResult> {
  const store: RateLimitStore | null = opts.store === undefined ? redis : opts.store;
  if (!store) return unavailable("no store", opts.onUnavailable ?? "allow");
  const nowSec = Math.floor((opts.now ?? Date.now()) / 1000);
  const window = Math.floor(nowSec / opts.windowSec);
  const key = `${RATE_LIMIT_KEY_PREFIX}${opts.key}:${window}`;
  const timeout = () => new Error("rate limit store timed out");
  try {
    const count = await withTimeout(store.incr(key), STORE_TIMEOUT_MS, timeout);
    if (count === 1) await withTimeout(store.expire(key, opts.windowSec + 1), STORE_TIMEOUT_MS, timeout);
    if (count <= opts.limit) return { allowed: true };
    return { allowed: false, retryAfterSec: Math.max(1, (window + 1) * opts.windowSec - nowSec) };
  } catch (err) {
    return unavailable(err instanceof Error ? err.message : String(err), opts.onUnavailable ?? "allow");
  }
}
