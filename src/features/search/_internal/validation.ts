import { z } from "zod";
import { LOCALES } from "@/shared/lib/i18n/config";

/** `GET /api/v1/public/search?q=&locale=`. The 2–200 rule is searchArticles' own (QUERY_INVALID). */
export const searchApiQuery = z.object({
  q: z.string().max(1000).default(""),
  locale: z.enum(LOCALES).default("th"),
});
