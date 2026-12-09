import { cleanQuery, getPublicCategory, listPublicArticles, publicArticlesQuery } from "@/features/articles/server";
import { ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

/** Spec §8: published articles, optionally of one category (by its slug) and one type. No sign-in. */
export async function GET(request: Request) {
  try {
    const query = publicArticlesQuery.parse(cleanQuery(new URL(request.url).searchParams));
    if (query.category === undefined) return ok(await listPublicArticles({ locale: query.locale, type: query.type }));

    const category = await getPublicCategory(query.locale, query.category);
    if (!category) return ok([]);
    return ok(await listPublicArticles({ locale: query.locale, type: query.type, categoryId: category.id }));
  } catch (error) {
    return handleApiError(error);
  }
}
