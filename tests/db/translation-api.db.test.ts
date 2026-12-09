import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { GET as statusRoute, POST as draftRoute } from "@/app/api/v1/admin/articles/[id]/translation-draft/route";
import { draftJobId, translateQueue } from "@/features/translation/_internal/translate-queue";
import { prisma } from "@/shared/lib/infra/prisma";
import { apiRequest, ctx, resetContent, signedIn } from "./content-helpers";
import { article, staffUser } from "./search-helpers";
import { clearTranslateQueue } from "./translation-helpers";

const path = (id: string) => `/api/v1/admin/articles/${id}/translation-draft`;
const THAI = { title: "ลงทะเบียนเรียน", content: "<p>เข้าระบบ</p>" };

beforeEach(async () => {
  await resetContent();
  await clearTranslateQueue();
});

afterAll(async () => {
  await clearTranslateQueue();
  await prisma.$disconnect();
});

const post = (id: string, opts: Parameters<typeof apiRequest>[2] = {}) => draftRoute(apiRequest("POST", path(id), { body: {}, ...opts }), ctx({ id }));
const get = (id: string, cookie?: string) => statusRoute(apiRequest("GET", path(id), { cookie }), ctx({ id }));
const queued = async () => (await translateQueue.queue()!.getJobs(["waiting", "delayed", "prioritized", "active"])).length;

describe("access to the translation-draft API (spec §5)", () => {
  it("answers 401 without a session, 403 to a USER and to another origin, and queues nothing", async () => {
    const a = await article(await staffUser(), { th: THAI });
    expect((await post(a.id)).status).toBe(401);
    expect((await get(a.id)).status).toBe(401);

    const user = await signedIn("USER");
    expect((await post(a.id, { cookie: user.cookie })).status).toBe(403);
    expect((await get(a.id, user.cookie)).status).toBe(403);

    const staff = await signedIn("STAFF");
    expect((await post(a.id, { cookie: staff.cookie, origin: "https://evil.example" })).status).toBe(403);
    expect(await queued()).toBe(0);
  });

  it("refuses a body that is not JSON (400) or not { overwrite?: boolean } (422)", async () => {
    const { cookie } = await signedIn("STAFF");
    const a = await article(await staffUser(), { th: THAI });
    expect((await post(a.id, { cookie, body: undefined, rawBody: "{nope" })).status).toBe(400);
    expect((await post(a.id, { cookie, body: { overwrite: "yes" } })).status).toBe(422);
    expect((await post(a.id, { cookie, body: { overwrite: true, text: "x" } })).status).toBe(422);
    expect(await queued()).toBe(0);
  });
});

describe("POST and GET /api/v1/admin/articles/[id]/translation-draft", () => {
  it("queues the draft (202) and reports idle, then running", async () => {
    const { cookie } = await signedIn("STAFF");
    const a = await article(await staffUser(), { th: THAI });

    const before = await get(a.id, cookie);
    expect(before.status).toBe(200);
    expect(await before.json()).toEqual({ success: true, data: { state: "idle" } });

    const started = await post(a.id, { cookie });
    expect(started.status).toBe(202);
    expect(await started.json()).toEqual({ success: true, data: { state: "running" } });
    expect((await translateQueue.queue()!.getJob(draftJobId(a.id)))!.data).toEqual({ articleId: a.id, enVersion: null });

    expect((await post(a.id, { cookie })).status).toBe(202);
    expect(await queued()).toBe(1);
    expect(await (await get(a.id, cookie)).json()).toEqual({ success: true, data: { state: "running" } });
  });

  it("asks for a confirmed overwrite when English exists, and carries its version in the job", async () => {
    const { cookie } = await signedIn("STAFF");
    const a = await article(await staffUser(), { th: THAI, en: { title: "Old", content: "<p>old</p>" } });
    const en = await prisma.articleTranslation.findUniqueOrThrow({ where: { articleId_locale: { articleId: a.id, locale: "en" } } });

    const refused = await post(a.id, { cookie });
    expect(refused.status).toBe(409);
    expect((await refused.json()).error.code).toBe("EN_EXISTS");
    expect(await queued()).toBe(0);

    expect((await post(a.id, { cookie, body: { overwrite: true } })).status).toBe(202);
    expect((await translateQueue.queue()!.getJob(draftJobId(a.id)))!.data).toEqual({ articleId: a.id, enVersion: en.updatedAt.toISOString() });
  });

  it("answers 404 (unknown or malformed id; GET of an unknown id is idle), 422 TH_CONTENT_REQUIRED and 409 EN_PUBLISHED", async () => {
    const { cookie } = await signedIn("STAFF");
    const userId = await staffUser();
    const unknown = randomUUID();
    expect((await post(unknown, { cookie })).status).toBe(404);
    expect((await get("not-a-uuid", cookie)).status).toBe(404);
    const malformed = await post("not-a-uuid", { cookie });
    expect(malformed.status).toBe(404);
    expect((await malformed.json()).error.code).toBe("NOT_FOUND");
    expect(await queued()).toBe(0);
    // An unknown article has no job: GET reads only the queue, so it answers idle.
    const unknownStatus = await get(unknown, cookie);
    expect(unknownStatus.status).toBe(200);
    expect(await unknownStatus.json()).toEqual({ success: true, data: { state: "idle" } });

    const empty = await article(userId, { th: { title: "ว่าง", content: "" } });
    const noThai = await post(empty.id, { cookie });
    expect(noThai.status).toBe(422);
    expect((await noThai.json()).error.code).toBe("TH_CONTENT_REQUIRED");

    const live = await article(userId, {
      th: { ...THAI, status: "PUBLISHED" },
      en: { title: "Live", content: "<p>live</p>", status: "PUBLISHED" },
    });
    const published = await post(live.id, { cookie, body: { overwrite: true } });
    expect(published.status).toBe(409);
    expect((await published.json()).error.code).toBe("EN_PUBLISHED");
    expect(await queued()).toBe(0);
  });
});
