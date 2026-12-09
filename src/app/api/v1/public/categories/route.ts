import { cleanQuery, listPublicCategories, publicLocaleQuery } from "@/features/articles/server";
import { ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

/** Spec §8: the active categories with their number of published articles. No sign-in. */
export async function GET(request: Request) {
  try {
    const { locale } = publicLocaleQuery.parse(cleanQuery(new URL(request.url).searchParams));
    return ok(await listPublicCategories(locale));
  } catch (error) {
    return handleApiError(error);
  }
}
