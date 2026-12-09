import { hitRateLimit, type RateLimitResult } from "@/shared/lib/infra/rate-limit";
import { SEARCH_RATE_LIMIT } from "./constants";

/**
 * Spec §8: 30 searches a minute per client IP, for the public API and the search page. Requests without a trustworthy
 * IP all share one key, `search:no-trusted-ip` (stricter, not looser, like better-auth's sign-in limit).
 */
export function checkSearchRateLimit(ip: string | null): Promise<RateLimitResult> {
  return hitRateLimit({
    key: ip ? `search:${ip}` : "search:no-trusted-ip",
    limit: SEARCH_RATE_LIMIT.limit,
    windowSec: SEARCH_RATE_LIMIT.windowSec,
  });
}
