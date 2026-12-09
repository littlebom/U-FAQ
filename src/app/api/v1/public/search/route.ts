import { cleanQuery } from "@/features/articles/server";
import { requestClientIp } from "@/features/auth/client-ip";
import { checkSearchRateLimit, searchApiQuery, searchArticles } from "@/features/search/server";
import { fail, ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

/** Spec §8: searchArticles for anyone, at most 30 requests a minute per client IP. */
export async function GET(request: Request) {
  try {
    const { q, locale } = searchApiQuery.parse(cleanQuery(new URL(request.url).searchParams));
    const limit = await checkSearchRateLimit(requestClientIp(request.headers));
    if (!limit.allowed) {
      const response = fail("RATE_LIMITED", "ค้นหาบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่", 429);
      response.headers.set("Retry-After", String(limit.retryAfterSec));
      return response;
    }
    return ok(await searchArticles({ query: q, locale }));
  } catch (error) {
    return handleApiError(error);
  }
}
