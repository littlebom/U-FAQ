import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { POST as createRoute } from "@/app/api/v1/admin/articles/route";
import { PATCH as patchRoute } from "@/app/api/v1/admin/articles/[id]/route";
import { POST as reindexRoute } from "@/app/api/v1/admin/articles/[id]/reindex/route";
import { DELETE as deleteCategoryRoute, PATCH as patchCategoryRoute } from "@/app/api/v1/admin/categories/[id]/route";
import { articleListQuery, listArticles } from "@/features/articles/server";
import { prisma } from "@/shared/lib/infra/prisma";
import { apiRequest, ctx, resetContent, signedIn } from "./content-helpers";
import { article, category, clearIndexQueue, queuedTranslationIds, staffUser } from "./search-helpers";

const PATH = "/api/v1/admin/articles";

beforeEach(async () => {
  await resetContent();
  await clearIndexQueue();
});

afterAll(async () => {
  await clearIndexQueue();
  await prisma.$disconnect();
});

const translationId = async (articleId: string, locale: "th" | "en") =>
  (await prisma.articleTranslation.findUniqueOrThrow({ where: { articleId_locale: { articleId, locale } } })).id;
const reindex = (cookie: string | undefined, id: string, origin?: string | null) =>
  reindexRoute(apiRequest("POST", `${PATH}/${id}/reindex`, { cookie, origin }), ctx({ id }));

describe("queueing the index after a save (spec §8 step 2)", () => {
  it("queues what a create or an edit published, and nothing for other edits", async () => {
    const { cookie } = await signedIn("STAFF");
    const created = await createRoute(apiRequest("POST", PATH, { cookie, body: { th: { title: "ก", content: "<p>ก</p>", status: "PUBLISHED" } } }));
    const { data } = (await created.json()) as { data: { id: string } };
    expect(await queuedTranslationIds()).toEqual([await translationId(data.id, "th")]);

    await clearIndexQueue();
    await patchRoute(apiRequest("PATCH", `${PATH}/${data.id}`, { cookie, body: { sortOrder: 3 } }), ctx({ id: data.id }));
    expect(await queuedTranslationIds()).toEqual([]);

    await patchRoute(
      apiRequest("PATCH", `${PATH}/${data.id}`, { cookie, body: { en: { title: "E", content: "<p>e</p>", status: "PUBLISHED" } } }),
      ctx({ id: data.id }),
    );
    expect(await queuedTranslationIds()).toEqual([await translationId(data.id, "en")]);
  });

  it("queues the published translations of a renamed or deleted category", async () => {
    const { cookie } = await signedIn("STAFF");
    const categoryId = await category("money", "การเงิน");
    const { th } = await article(await staffUser(), { categoryId, th: { title: "ค่าเทอม", content: "<p>x</p>", status: "PUBLISHED" } });

    const renamed = await patchCategoryRoute(
      apiRequest("PATCH", `/api/v1/admin/categories/${categoryId}`, { cookie, body: { th: { name: "การเงินและทุน" } } }),
      ctx({ id: categoryId }),
    );
    expect(renamed.status).toBe(200);
    expect(((await renamed.json()) as { data: { th: { name: string } } }).data.th.name).toBe("การเงินและทุน");
    expect(await queuedTranslationIds()).toEqual([th]);

    await clearIndexQueue();
    const deleted = await deleteCategoryRoute(apiRequest("DELETE", `/api/v1/admin/categories/${categoryId}`, { cookie }), ctx({ id: categoryId }));
    expect(deleted.status).toBe(200);
    expect(await queuedTranslationIds()).toEqual([th]);
  });
});

describe("POST /api/v1/admin/articles/[id]/reindex", () => {
  it("sets the published translations PENDING and queues them", async () => {
    const { cookie } = await signedIn("STAFF");
    const { id, th } = await article(await staffUser(), { th: { title: "ก", content: "<p>ก</p>", status: "PUBLISHED" } });
    await prisma.$executeRaw`UPDATE article_translations SET index_status = 'FAILED', index_error = 'x' WHERE id = ${th}::uuid`;

    const res = await reindex(cookie, id);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, data: { queued: 1 } });
    const row = await prisma.articleTranslation.findUniqueOrThrow({ where: { id: th } });
    expect(row.indexStatus).toBe("PENDING");
    expect(row.indexError).toBeNull();
    expect(await queuedTranslationIds()).toEqual([th]);
  });

  it("answers 422 NOTHING_TO_INDEX for a draft, 404 for an unknown article, 403 to another origin and to a USER", async () => {
    const staff = await signedIn("STAFF");
    const { id } = await article(await staffUser(), { th: { title: "ร่าง", content: "<p>x</p>" } });
    const draft = await reindex(staff.cookie, id);
    expect(draft.status).toBe(422);
    expect(((await draft.json()) as { error: { code: string } }).error.code).toBe("NOTHING_TO_INDEX");
    expect((await reindex(staff.cookie, randomUUID())).status).toBe(404);
    expect((await reindex(staff.cookie, id, "https://evil.example")).status).toBe(403);
    const user = await signedIn("USER");
    expect((await reindex(user.cookie, id)).status).toBe(403);
  });
});

describe("the admin list shows and filters the index state (spec §9)", () => {
  it("gives each language its index state and filters by it", async () => {
    const userId = await staffUser();
    const published = await article(userId, { th: { title: "เผยแพร่", content: "<p>x</p>", status: "PUBLISHED" } });
    const draft = await article(userId, { th: { title: "ร่าง", content: "<p>x</p>" } });
    await prisma.$executeRaw`UPDATE article_translations SET index_status = 'READY' WHERE id = ${published.th}::uuid`;

    const ready = await listArticles(articleListQuery.parse({ indexStatus: "READY" }));
    expect(ready.data.map((row) => row.id)).toEqual([published.id]);
    expect(ready.data[0].th).toEqual({ title: "เผยแพร่", status: "PUBLISHED", indexStatus: "READY" });
    expect((await listArticles(articleListQuery.parse({ indexStatus: "NONE" }))).data.map((row) => row.id)).toEqual([draft.id]);
    expect((await listArticles(articleListQuery.parse({ status: "PUBLISHED", indexStatus: "NONE" }))).data).toEqual([]);
  });
});
