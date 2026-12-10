import { z } from "zod";
import { LOCALES } from "@/shared/lib/i18n/config";
import { CATEGORY_SLUG } from "./category-slug";

const emptyToNull = (value: string | null | undefined) => value || null;

const categoryText = z.object({
  name: z.string().trim().min(1).max(255),
  description: z.string().trim().max(2000).nullish().transform(emptyToNull),
});

export const createCategoryInput = z.object({
  slug: z.string().trim().toLowerCase().min(1).max(100).regex(CATEGORY_SLUG),
  icon: z.string().trim().max(50).nullish().transform(emptyToNull),
  isActive: z.boolean().default(true),
  th: categoryText,
  en: categoryText.nullish().transform((value) => value ?? null),
});

/** `en: null` removes the English name. The slug is not here: it never changes (plan decision 8). */
export const updateCategoryInput = z
  .strictObject({
    icon: z.string().trim().max(50).nullable().transform(emptyToNull).optional(),
    isActive: z.boolean().optional(),
    th: categoryText.optional(),
    en: categoryText.nullable().optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), { message: "nothing to update" });

/** Every category id, in the order they should appear. */
export const reorderCategoriesInput = z.object({ ids: z.array(z.uuid()).min(1).max(500) });

const status = z.enum(["DRAFT", "PUBLISHED"]);
const type = z.enum(["FAQ", "GUIDE"]);
const indexStatus = z.enum(["NONE", "PENDING", "READY", "FAILED"]);
const sortOrder = z.number().int().min(0).max(100_000);

/** What the admin home's "needs action" list links to (plan 1G decision 6). `any`: one of the three. */
export const ARTICLE_NEEDS = ["any", "noEnglish", "aiDraft", "indexFailed"] as const;
export type ArticleNeed = (typeof ARTICLE_NEEDS)[number];

/** One language of an article. Without `status` a new translation is a draft and an existing one keeps its status. */
const translationInput = z.object({
  title: z.string().trim().min(1).max(500),
  excerpt: z.string().trim().max(500).nullish().transform(emptyToNull),
  content: z.string().max(200_000),
  status: status.optional(),
});

export const createArticleInput = z.object({
  type: type.default("FAQ"),
  categoryId: z.uuid().nullish().transform((value) => value ?? null),
  sortOrder: sortOrder.default(0),
  th: translationInput,
  en: translationInput.nullish().transform((value) => value ?? null),
});

/** `en: null` deletes the English translation. `categoryId: null` takes the article out of its category. */
export const updateArticleInput = z
  .object({
    type: type.optional(),
    categoryId: z.uuid().nullable().optional(),
    sortOrder: sortOrder.optional(),
    th: translationInput.optional(),
    en: translationInput.nullable().optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), { message: "nothing to update" });

export const articleListQuery = z.object({
  status: status.optional(),
  indexStatus: indexStatus.optional(),
  type: type.optional(),
  categoryId: z.union([z.uuid(), z.literal("none")]).optional(),
  needs: z.enum(ARTICLE_NEEDS).optional(),
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(100).default(20),
});

export const publicLocaleQuery = z.object({ locale: z.enum(LOCALES).default("th") });
export const publicArticlesQuery = z.object({
  locale: z.enum(LOCALES).default("th"),
  category: z.string().max(100).optional(),
  type: type.optional(),
});

export type CreateCategoryInput = z.infer<typeof createCategoryInput>;
export type UpdateCategoryInput = z.infer<typeof updateCategoryInput>;
export type TranslationInput = z.infer<typeof translationInput>;
export type CreateArticleInput = z.infer<typeof createArticleInput>;
export type UpdateArticleInput = z.infer<typeof updateArticleInput>;
export type ArticleListQuery = z.infer<typeof articleListQuery>;

/** Query parameters without empty values (`?status=&type=FAQ` from a filter form), first value of a repeated one. */
export function cleanQuery(raw: URLSearchParams | Record<string, string | string[] | undefined>): Record<string, string> {
  const entries: Array<[string, string | undefined]> =
    raw instanceof URLSearchParams
      ? [...raw.entries()].reverse()
      : Object.entries(raw).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value]);
  const out: Record<string, string> = {};
  for (const [key, value] of entries) {
    if (typeof value === "string" && value !== "") out[key] = value;
  }
  return out;
}
