import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { GET as listRoute } from "@/app/api/v1/admin/articles/route";
import { articleListQuery, listArticles } from "@/features/articles/server";
import { getDashboard } from "@/features/dashboard/server";
import { prisma } from "@/shared/lib/infra/prisma";
import { apiRequest, resetContent, signedIn } from "./content-helpers";
import { article, staffUser } from "./search-helpers";

beforeEach(resetContent);

afterAll(async () => {
  await prisma.$disconnect();
});

const titles = async (needs: string) => (await listArticles(articleListQuery.parse({ needs }))).data.map((row) => row.th.title).sort();

/**
 * thaiOnly: Thai published, no English.          aiDraft: Thai published, English an AI draft.
 * staffDraft: Thai published, English a draft a person wrote (in no group).
 * failed: both published, the English index FAILED.   draftOnly: a Thai draft (in no group).
 * failedBoth: both published, both indexes FAILED (one article, two failed texts).
 * failedThaiOnly: Thai published and FAILED, no English (in two groups: noEnglish and indexFailed).
 */
async function seed() {
  const userId = await staffUser();
  const th = (title: string, status?: "PUBLISHED") => ({ title, content: "<p>ก</p>", ...(status ? { status } : {}) });
  await article(userId, { th: th("thaiOnly", "PUBLISHED") });
  const ai = await article(userId, { th: th("aiDraft", "PUBLISHED"), en: { title: "ai", content: "<p>a</p>" } });
  await article(userId, { th: th("staffDraft", "PUBLISHED"), en: { title: "staff", content: "<p>a</p>" } });
  const failed = await article(userId, { th: th("failed", "PUBLISHED"), en: { title: "failed en", content: "<p>a</p>", status: "PUBLISHED" } });
  await article(userId, { th: th("draftOnly") });
  const both = await article(userId, { th: th("failedBoth", "PUBLISHED"), en: { title: "both en", content: "<p>a</p>", status: "PUBLISHED" } });
  const thaiFailed = await article(userId, { th: th("failedThaiOnly", "PUBLISHED") });
  await prisma.articleTranslation.update({ where: { id: ai.en! }, data: { aiDrafted: true } });
  for (const id of [failed.en!, both.th, both.en!, thaiFailed.th]) {
    await prisma.$executeRaw`UPDATE article_translations SET index_status = 'FAILED' WHERE id = ${id}::uuid`;
  }
}

describe("the needs filter of the admin article list", () => {
  it("keeps the articles of each group, and of any group", async () => {
    await seed();
    expect(await titles("noEnglish")).toEqual(["failedThaiOnly", "thaiOnly"]);
    expect(await titles("aiDraft")).toEqual(["aiDraft"]);
    expect(await titles("indexFailed")).toEqual(["failed", "failedBoth", "failedThaiOnly"]);
    expect(await titles("any")).toEqual(["aiDraft", "failed", "failedBoth", "failedThaiOnly", "thaiOnly"]);
  });

  it("agrees with the counts of the admin home: per article, and an article in two groups once in the total", async () => {
    await seed();
    const { needs, index } = await getDashboard({ includeUsers: false });
    const listed = async (kind: string) => (await listArticles(articleListQuery.parse({ needs: kind }))).meta.total;
    for (const kind of ["noEnglish", "aiDraft", "indexFailed"] as const) {
      expect(await listed(kind), kind).toBe(needs.counts[kind]);
    }
    expect(needs.counts).toEqual({ noEnglish: 2, aiDraft: 1, indexFailed: 3 });
    // failedBoth has two failed texts and is one article; the index card still counts the four texts.
    expect(index.FAILED).toBe(4);
    // failedThaiOnly is in two groups: the headline and "see all" count it once, so the total is 5, not 2 + 1 + 3.
    expect(needs.total).toBe(5);
    expect(await listed("any")).toBe(needs.total);
  });

  it("combines with the other filters and is read from the URL by the API", async () => {
    await seed();
    // DRAFT alone keeps aiDraft, staffDraft and draftOnly; with needs=any only the first is left.
    const drafts = async (needs?: string) =>
      (await listArticles(articleListQuery.parse({ status: "DRAFT", ...(needs ? { needs } : {}) }))).data.map((row) => row.th.title).sort();
    expect(await drafts()).toEqual(["aiDraft", "draftOnly", "staffDraft"]);
    const kept = await drafts("any");
    expect(kept).toEqual(["aiDraft"]);
    expect(kept).not.toContain("staffDraft");
    expect(kept).not.toContain("draftOnly");

    const { cookie } = await signedIn("STAFF");
    const res = await listRoute(apiRequest("GET", "/api/v1/admin/articles?needs=aiDraft", { cookie }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: Array<{ th: { title: string } }>; meta: { total: number } };
    expect(body.data.map((row) => row.th.title)).toEqual(["aiDraft"]);
    expect(body.meta.total).toBe(1);
    expect((await listRoute(apiRequest("GET", "/api/v1/admin/articles?needs=nope", { cookie }))).status).toBe(422);
  });
});
