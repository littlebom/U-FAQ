import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { GET as listRoute, POST as createRoute } from "@/app/api/v1/admin/categories/route";
import { DELETE as deleteRoute, PATCH as patchRoute } from "@/app/api/v1/admin/categories/[id]/route";
import { POST as reorderRoute } from "@/app/api/v1/admin/categories/reorder/route";
import { prisma } from "@/shared/lib/infra/prisma";
import { apiRequest, ctx, resetContent, signedIn } from "./content-helpers";

const PATH = "/api/v1/admin/categories";

beforeEach(resetContent);

afterAll(async () => {
  await prisma.$disconnect();
});

async function create(cookie: string, body: unknown) {
  return createRoute(apiRequest("POST", PATH, { cookie, body }));
}

describe("access to /api/v1/admin/categories", () => {
  it("answers 401 without a session and 403 to a USER, on every handler", async () => {
    const id = randomUUID();
    expect((await listRoute(apiRequest("GET", PATH))).status).toBe(401);
    expect((await createRoute(apiRequest("POST", PATH, { body: {} }))).status).toBe(401);
    expect((await patchRoute(apiRequest("PATCH", `${PATH}/${id}`, { body: {} }), ctx({ id }))).status).toBe(401);
    expect((await deleteRoute(apiRequest("DELETE", `${PATH}/${id}`), ctx({ id }))).status).toBe(401);
    expect((await reorderRoute(apiRequest("POST", `${PATH}/reorder`, { body: {} }))).status).toBe(401);

    const { cookie } = await signedIn("USER");
    expect((await listRoute(apiRequest("GET", PATH, { cookie }))).status).toBe(403);
    expect((await create(cookie, { slug: "x", th: { name: "ก" } })).status).toBe(403);
    expect(await prisma.category.count()).toBe(0);
  });

  it("refuses a request from another origin (403), a body that is not JSON (400) and a bad slug (422)", async () => {
    const { cookie } = await signedIn("STAFF");
    const body = { slug: "ok", th: { name: "ก" } };
    expect((await createRoute(apiRequest("POST", PATH, { cookie, body, origin: "https://evil.example" }))).status).toBe(403);
    expect((await createRoute(apiRequest("POST", PATH, { cookie, body, origin: null }))).status).toBe(403);
    expect((await createRoute(apiRequest("POST", PATH, { cookie, rawBody: "{nope" }))).status).toBe(400);
    const invalid = await create(cookie, { slug: "ทะเบียน", th: { name: "ก" } });
    expect(invalid.status).toBe(422);
    expect(await invalid.json()).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
    expect(await prisma.category.count()).toBe(0);
  });
});

describe("categories", () => {
  it("creates a category with both names and lists it in creation order", async () => {
    const { cookie } = await signedIn("STAFF");
    const res = await create(cookie, {
      slug: "registration",
      icon: "R",
      th: { name: "ทะเบียน", description: "การลงทะเบียนเรียน" },
      en: { name: "Registration" },
    });
    expect(res.status).toBe(201);
    expect((await res.json()).data).toMatchObject({
      slug: "registration",
      icon: "R",
      sortOrder: 0,
      isActive: true,
      th: { name: "ทะเบียน", description: "การลงทะเบียนเรียน" },
      en: { name: "Registration", description: null },
      articleCount: 0,
    });
    await create(cookie, { slug: "fees", th: { name: "ค่าธรรมเนียม" } });

    const list = (await (await listRoute(apiRequest("GET", PATH, { cookie }))).json()).data;
    expect(list.map((c: { slug: string; sortOrder: number }) => [c.slug, c.sortOrder])).toEqual([
      ["registration", 0],
      ["fees", 1],
    ]);
    expect(list[1].en).toBeNull();
  });

  it("answers 409 SLUG_TAKEN for a slug that exists", async () => {
    const { cookie } = await signedIn("ADMIN");
    await create(cookie, { slug: "fees", th: { name: "ค่าธรรมเนียม" } });
    const res = await create(cookie, { slug: "fees", th: { name: "อีกหมวด" } });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: { code: "SLUG_TAKEN" } });
  });

  it("changes names, removes the English name, hides the category, and keeps the slug", async () => {
    const { cookie } = await signedIn("STAFF");
    const { id } = (await (await create(cookie, { slug: "fees", th: { name: "ค่าเทอม" }, en: { name: "Fees" } })).json()).data;

    const renamed = await patchRoute(
      apiRequest("PATCH", `${PATH}/${id}`, { cookie, body: { th: { name: "ค่าธรรมเนียม" }, en: null, isActive: false, icon: "฿" } }),
      ctx({ id }),
    );
    expect(renamed.status).toBe(200);
    expect((await renamed.json()).data).toMatchObject({
      slug: "fees",
      icon: "฿",
      isActive: false,
      th: { name: "ค่าธรรมเนียม", description: null },
      en: null,
    });

    const withEnglish = await patchRoute(apiRequest("PATCH", `${PATH}/${id}`, { cookie, body: { en: { name: "Fees" } } }), ctx({ id }));
    expect((await withEnglish.json()).data).toMatchObject({ th: { name: "ค่าธรรมเนียม" }, en: { name: "Fees" }, isActive: false });

    const slugChange = await patchRoute(apiRequest("PATCH", `${PATH}/${id}`, { cookie, body: { slug: "other" } }), ctx({ id }));
    expect(slugChange.status).toBe(422);
  });

  it("answers 404 for an unknown id and for an id that is not a uuid", async () => {
    const { cookie } = await signedIn("STAFF");
    const unknown = randomUUID();
    const body = { isActive: false };
    expect((await patchRoute(apiRequest("PATCH", `${PATH}/${unknown}`, { cookie, body }), ctx({ id: unknown }))).status).toBe(404);
    expect((await patchRoute(apiRequest("PATCH", `${PATH}/nope`, { cookie, body }), ctx({ id: "nope" }))).status).toBe(404);
    expect((await deleteRoute(apiRequest("DELETE", `${PATH}/${unknown}`, { cookie }), ctx({ id: unknown }))).status).toBe(404);
  });

  it("reorders when given every id once, and answers 409 REORDER_MISMATCH otherwise", async () => {
    const { cookie } = await signedIn("STAFF");
    const ids: string[] = [];
    for (const slug of ["a", "b", "c"]) ids.push((await (await create(cookie, { slug, th: { name: slug } })).json()).data.id);

    const res = await reorderRoute(apiRequest("POST", `${PATH}/reorder`, { cookie, body: { ids: [ids[2], ids[0], ids[1]] } }));
    expect(res.status).toBe(200);
    expect((await res.json()).data.map((c: { slug: string }) => c.slug)).toEqual(["c", "a", "b"]);

    const partial = await reorderRoute(apiRequest("POST", `${PATH}/reorder`, { cookie, body: { ids: [ids[0], ids[1]] } }));
    expect(partial.status).toBe(409);
    expect(await partial.json()).toMatchObject({ error: { code: "REORDER_MISMATCH" } });
    const repeated = await reorderRoute(apiRequest("POST", `${PATH}/reorder`, { cookie, body: { ids: [ids[0], ids[0], ids[1]] } }));
    expect(repeated.status).toBe(409);
  });

  it("queues the published articles of a renamed or deleted category for the index again, and nothing for other changes", async () => {
    const { cookie } = await signedIn("STAFF");
    const { id } = (await (await create(cookie, { slug: "fees", th: { name: "ค่าเทอม" } })).json()).data;
    const article = await prisma.article.create({
      data: {
        categoryId: id,
        translations: {
          create: [
            { locale: "th", title: "ไทย", slug: "th-ready", content: "<p>ก</p>", contentText: "ก", status: "PUBLISHED", indexStatus: "READY" },
            { locale: "en", title: "Draft", slug: "en-draft", content: "", contentText: "", status: "DRAFT" },
          ],
        },
      },
    });
    const state = async (locale: "th" | "en") =>
      (await prisma.articleTranslation.findUniqueOrThrow({ where: { articleId_locale: { articleId: article.id, locale } } })).indexStatus;
    const markReady = () =>
      prisma.articleTranslation.updateMany({ where: { articleId: article.id, locale: "th" }, data: { indexStatus: "READY" } });
    const patchCategory = (body: unknown) => patchRoute(apiRequest("PATCH", `${PATH}/${id}`, { cookie, body }), ctx({ id }));

    // Same name, another icon, hidden: the chunks are still right.
    await patchCategory({ icon: "฿", isActive: false, th: { name: "ค่าเทอม" } });
    expect(await state("th")).toBe("READY");

    await patchCategory({ th: { name: "ค่าธรรมเนียม" } });
    expect([await state("th"), await state("en")]).toEqual(["PENDING", "NONE"]);

    await markReady();
    await patchCategory({ en: { name: "Fees" } });
    expect(await state("th")).toBe("PENDING");

    await markReady();
    expect((await deleteRoute(apiRequest("DELETE", `${PATH}/${id}`, { cookie }), ctx({ id }))).status).toBe(200);
    expect(await state("th")).toBe("PENDING");
  });

  it("deletes a category and leaves its articles without one", async () => {
    const { cookie } = await signedIn("STAFF");
    const { id } = (await (await create(cookie, { slug: "fees", th: { name: "ค่าธรรมเนียม" } })).json()).data;
    const article = await prisma.article.create({ data: { categoryId: id } });

    const list = (await (await listRoute(apiRequest("GET", PATH, { cookie }))).json()).data;
    expect(list[0].articleCount).toBe(1);

    const res = await deleteRoute(apiRequest("DELETE", `${PATH}/${id}`, { cookie }), ctx({ id }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true });
    expect(await prisma.category.count()).toBe(0);
    expect(await prisma.categoryTranslation.count()).toBe(0);
    expect((await prisma.article.findUniqueOrThrow({ where: { id: article.id } })).categoryId).toBeNull();
  });
});
