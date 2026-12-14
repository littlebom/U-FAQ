import { z } from "zod";
import { articlePath, cleanQuery } from "@/features/articles/server";
import { requestClientIp } from "@/features/auth/client-ip";
import { checkSuggestLimit, SUGGEST_LIMIT, SUGGEST_MIN_CHARS } from "@/features/questions/server";
import { searchArticles } from "@/features/search/server";
import { getQuestionSettings } from "@/features/settings/server";
import { LOCALES } from "@/shared/lib/i18n/config";
import { fail, ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

const query = z.object({ q: z.string().max(200).default(""), locale: z.enum(LOCALES).default("th") });

/** Spec 2 §6: articles near the title a person is typing into the ask form. Words only: no AI call, no search log. */
export async function GET(request: Request) {
  try {
    const { q, locale } = query.parse(cleanQuery(new URL(request.url).searchParams));
    const limit = await checkSuggestLimit(requestClientIp(request.headers));
    if (!limit.allowed) {
      const response = fail("RATE_LIMITED", "เรียกบ่อยเกินไป กรุณารอสักครู่", 429);
      response.headers.set("Retry-After", String(limit.retryAfterSec));
      return response;
    }
    const text = q.trim();
    if (Array.from(text).length < SUGGEST_MIN_CHARS || (await getQuestionSettings()).questionMode === "CLOSED") return ok({ items: [] });
    const { hits } = await searchArticles({ query: text, locale, limit: SUGGEST_LIMIT, mode: "lexical" });
    return ok({
      items: hits.map((hit) => ({ title: hit.title, path: articlePath(locale, hit.slug), contentLocale: hit.contentLocale })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
