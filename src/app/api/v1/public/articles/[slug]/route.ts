import { cleanQuery, decodeSlug, getPublicArticle, publicLocaleQuery, recordArticleView } from "@/features/articles/server";
import { fail, ok } from "@/shared/lib/utils/api-response";
import { handleApiError } from "@/shared/lib/utils/errors";

type Ctx = { params: Promise<{ slug: string }> };

/** Spec §8: one published article, and one more view. A slug of the other language answers with this language's article. */
export async function GET(request: Request, { params }: Ctx) {
  try {
    const { locale } = publicLocaleQuery.parse(cleanQuery(new URL(request.url).searchParams));
    let result = await getPublicArticle(locale, decodeSlug((await params).slug));
    if (result.kind === "redirect") result = await getPublicArticle(locale, result.slug);
    if (result.kind !== "found") return fail("NOT_FOUND", "ไม่พบบทความ", 404);
    await recordArticleView(result.article.id);
    return ok(result.article);
  } catch (error) {
    return handleApiError(error);
  }
}
