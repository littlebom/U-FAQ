import { hitRateLimit, type RateLimitResult } from "@/shared/lib/infra/rate-limit";
import { SEARCH_RATE_LIMIT } from "./constants";

/** Spec §8: 30 searches a minute per client IP, for the public API and the search page. No trustworthy IP: not limited. */
export function checkSearchRateLimit(ip: string | null): Promise<RateLimitResult> {
  if (!ip) return Promise.resolve({ allowed: true });
  return hitRateLimit({ key: `search:${ip}`, limit: SEARCH_RATE_LIMIT.limit, windowSec: SEARCH_RATE_LIMIT.windowSec });
}
