import { logger } from "@/shared/lib/infra/logger";
import { withTimeout } from "@/shared/lib/infra/queue/define-queue";
import { redis } from "@/shared/lib/infra/redis";

export interface RateLimitStore {
  incr(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<unknown>;
}

export type RateLimitResult = { allowed: true } | { allowed: false; retryAfterSec: number };

const STORE_TIMEOUT_MS = 500;
let lastWarning = 0;

function allow(reason: string): RateLimitResult {
  const now = Date.now();
  if (now - lastWarning > 60_000) {
    lastWarning = now;
    logger.warn("rate limit not applied", { component: "rate-limit", reason });
  }
  return { allowed: true };
}

/**
 * A fixed-window counter in Redis: `limit` hits per `windowSec` for one key, shared by every web instance (spec §8).
 * Without Redis, or when it fails or takes over 500 ms, the hit is allowed and a warning is logged at most once a minute.
 * The key is never logged (it holds a client address).
 */
export async function hitRateLimit(opts: {
  key: string;
  limit: number;
  windowSec: number;
  /** undefined: the app's Redis client · null: none */
  store?: RateLimitStore | null;
  now?: number;
}): Promise<RateLimitResult> {
  const store: RateLimitStore | null = opts.store === undefined ? redis : opts.store;
  if (!store) return allow("no store");
  const nowSec = Math.floor((opts.now ?? Date.now()) / 1000);
  const window = Math.floor(nowSec / opts.windowSec);
  const key = `rl:${opts.key}:${window}`;
  const timeout = () => new Error("rate limit store timed out");
  try {
    const count = await withTimeout(store.incr(key), STORE_TIMEOUT_MS, timeout);
    if (count === 1) await withTimeout(store.expire(key, opts.windowSec + 1), STORE_TIMEOUT_MS, timeout);
    if (count <= opts.limit) return { allowed: true };
    return { allowed: false, retryAfterSec: Math.max(1, (window + 1) * opts.windowSec - nowSec) };
  } catch (err) {
    return allow(err instanceof Error ? err.message : String(err));
  }
}
