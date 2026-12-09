import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma";
import { prisma } from "@/shared/lib/infra/prisma";
import { AppError, errors } from "@/shared/lib/utils/errors";
import type { AdminCategory, CategoryText } from "./types";
import type { CreateCategoryInput, UpdateCategoryInput } from "./validation";

const INCLUDE = { translations: true, _count: { select: { articles: true } } } satisfies Prisma.CategoryInclude;
type Row = Prisma.CategoryGetPayload<{ include: typeof INCLUDE }>;

function toAdminCategory(row: Row): AdminCategory {
  const text = (locale: "th" | "en"): CategoryText | null => {
    const translation = row.translations.find((t) => t.locale === locale);
    return translation ? { name: translation.name, description: translation.description } : null;
  };
  return {
    id: row.id,
    slug: row.slug,
    icon: row.icon,
    sortOrder: row.sortOrder,
    isActive: row.isActive,
    // Every category is created with a Thai name; the slug stands in only if a row was damaged by hand.
    th: text("th") ?? { name: row.slug, description: null },
    en: text("en"),
    articleCount: row._count.articles,
  };
}

function prismaCode(error: unknown): unknown {
  return typeof error === "object" && error !== null ? (error as { code?: unknown }).code : undefined;
}

/** Prisma P2002: a unique constraint failed. */
function isUniqueViolation(error: unknown): boolean {
  return prismaCode(error) === "P2002";
}

export async function listCategories(): Promise<AdminCategory[]> {
  const rows = await prisma.category.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], include: INCLUDE });
  return rows.map(toAdminCategory);
}

/** A new category goes to the end of the list. */
export async function createCategory(input: CreateCategoryInput): Promise<AdminCategory> {
  const last = await prisma.category.findFirst({ orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
  try {
    const row = await prisma.category.create({
      data: {
        slug: input.slug,
        icon: input.icon,
        isActive: input.isActive,
        sortOrder: (last?.sortOrder ?? -1) + 1,
        translations: {
          create: [{ locale: "th" as const, ...input.th }, ...(input.en ? [{ locale: "en" as const, ...input.en }] : [])],
        },
      },
      include: INCLUDE,
    });
    return toAdminCategory(row);
  } catch (error) {
    if (isUniqueViolation(error)) throw new AppError("SLUG_TAKEN", "slug นี้ถูกใช้แล้ว", 409);
    throw error;
  }
}

/**
 * Every chunk of an article starts with its category's name (spec §8 step 3). When that name changes or goes away, the
 * published translations of the category's articles wait for the index again. Returns their ids for the route to queue.
 */
async function queueReindex(tx: Prisma.TransactionClient, categoryId: string): Promise<string[]> {
  const rows = await tx.articleTranslation.findMany({ where: { status: "PUBLISHED", article: { categoryId } }, select: { id: true } });
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  await tx.articleTranslation.updateMany({ where: { id: { in: ids } }, data: { indexStatus: "PENDING", indexError: null } });
  return ids;
}

async function findExisting(id: string) {
  // An id that is not a uuid is "no such category", not a database error.
  if (!z.uuid().safeParse(id).success) throw errors.notFound("ไม่พบหมวดหมู่");
  const existing = await prisma.category.findUnique({ where: { id }, select: { translations: { select: { locale: true, name: true } } } });
  if (!existing) throw errors.notFound("ไม่พบหมวดหมู่");
  return existing;
}

export async function updateCategory(id: string, input: UpdateCategoryInput): Promise<{ category: AdminCategory; toIndex: string[] }> {
  const existing = await findExisting(id);
  const nameOf = (locale: "th" | "en") => existing.translations.find((t) => t.locale === locale)?.name ?? null;
  const renamed =
    (input.th !== undefined && input.th.name !== nameOf("th")) ||
    (input.en !== undefined && (input.en?.name ?? null) !== nameOf("en"));

  // The category can be deleted between findExisting and the transaction: a translation then points at no category
  // (P2003) or the update finds no row (P2025). Both are "no such category".
  try {
    const result = await prisma.$transaction(async (tx) => {
      if (input.th) {
        await tx.categoryTranslation.upsert({
          where: { categoryId_locale: { categoryId: id, locale: "th" } },
          create: { categoryId: id, locale: "th", ...input.th },
          update: input.th,
        });
      }
      if (input.en === null) {
        await tx.categoryTranslation.deleteMany({ where: { categoryId: id, locale: "en" } });
      } else if (input.en) {
        await tx.categoryTranslation.upsert({
          where: { categoryId_locale: { categoryId: id, locale: "en" } },
          create: { categoryId: id, locale: "en", ...input.en },
          update: input.en,
        });
      }
      const toIndex = renamed ? await queueReindex(tx, id) : [];
      const row = await tx.category.update({
        where: { id },
        data: {
          ...(input.icon !== undefined ? { icon: input.icon } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        },
        include: INCLUDE,
      });
      return { row, toIndex };
    });
    return { category: toAdminCategory(result.row), toIndex: result.toIndex };
  } catch (error) {
    const code = prismaCode(error);
    if (code === "P2003" || code === "P2025") throw errors.notFound("ไม่พบหมวดหมู่");
    throw error;
  }
}

/**
 * Deleting is allowed while the category has articles: they keep existing with categoryId null (ON DELETE SET NULL),
 * and their published translations are queued for the index again, because their chunks still name the category.
 */
export async function deleteCategory(id: string): Promise<{ toIndex: string[] }> {
  await findExisting(id);
  const toIndex = await prisma.$transaction(async (tx) => {
    const ids = await queueReindex(tx, id);
    await tx.category.delete({ where: { id } });
    return ids;
  });
  return { toIndex };
}

/** `ids` is every category exactly once, in the new order. A stale list (someone added or deleted one) is refused. */
export async function reorderCategories(ids: string[]): Promise<AdminCategory[]> {
  const known = new Set((await prisma.category.findMany({ select: { id: true } })).map((category) => category.id));
  const complete = ids.length === known.size && new Set(ids).size === ids.length && ids.every((id) => known.has(id));
  if (!complete) throw new AppError("REORDER_MISMATCH", "รายการหมวดหมู่เปลี่ยนไปแล้ว กรุณาโหลดหน้าใหม่", 409);

  await prisma.$transaction(ids.map((id, index) => prisma.category.update({ where: { id }, data: { sortOrder: index } })));
  return listCategories();
}
