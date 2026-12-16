import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { GET as conversationRoute } from "@/app/api/v1/admin/chat/conversations/[id]/route";
import { GET as conversationsRoute } from "@/app/api/v1/admin/chat/conversations/route";
import { POST as createArticleRoute } from "@/app/api/v1/admin/articles/route";
import { GET as unansweredRoute } from "@/app/api/v1/admin/chat/unanswered/route";
import { getChatDraftSource, getChatOverview, getConversationForStaff, listConversations, listUnanswered } from "@/features/chat/server";
import { saveChatSettings } from "@/features/settings/server";
import { prisma } from "@/shared/lib/infra/prisma";
import { apiRequest, ctx, resetContent, signedIn } from "./content-helpers";
import { clearIndexQueue, queuedTranslationIds } from "./search-helpers";

const BASE_API = "/api/v1/admin/chat";
const MISSING = "0b0f6f0e-0000-4000-8000-00000000dead";
const at = (iso: string) => new Date(iso);
/** The first Bangkok day of the overview's week (today in Bangkok and the six days before), as YYYY-MM-DD. */
const firstDay = () => new Date(Date.now() + 7 * 60 * 60_000 - 6 * 24 * 60 * 60_000).toISOString().slice(0, 10);
const body = async <T>(res: Response) => (await res.json()) as { data: T; meta?: { total: number; page: number; perPage: number; totalPages: number } };

const conversation = (data: Record<string, unknown> = {}) => prisma.chatConversation.create({ data: { locale: "th", tokenHash: "a".repeat(64), ...data } as never });
const turn = (conversationId: string, data: Record<string, unknown> = {}) =>
  prisma.chatTurn.create({ data: { conversationId, question: "ลงทะเบียนอย่างไร", outcome: "ANSWERED", answer: "ทำที่เว็บทะเบียน", ...data } as never });

beforeEach(async () => {
  await resetContent();
  await prisma.setting.deleteMany();
});
afterAll(async () => {
  await prisma.setting.deleteMany();
  await prisma.$disconnect();
});

describe("listUnanswered (spec 3 §9)", () => {
  it("lists NO_ANSWER turns, newest first, by what was searched, within the Bangkok days asked for", async () => {
    const c = await conversation({ locale: "en" });
    await turn(c.id);
    await turn(c.id, { outcome: "ERROR", answer: null });
    const older = await turn(c.id, { outcome: "NO_ANSWER", answer: null, question: "แล้วที่จอดรถล่ะ", standaloneQuery: "ที่จอดรถนิสิตอยู่ที่ไหน", createdAt: at("2026-12-01T16:59:00Z") });
    const newer = await turn(c.id, { outcome: "NO_ANSWER", answer: null, question: "หอพักเปิดเมื่อไร", standaloneQuery: null, createdAt: at("2026-12-01T17:01:00Z") });

    const all = await listUnanswered({ page: 1 });
    expect(all.meta).toEqual({ page: 1, perPage: 50, total: 2, totalPages: 1 });
    expect(all.data).toEqual([
      { turnId: newer.id, conversationId: c.id, query: "หอพักเปิดเมื่อไร", locale: "en", createdAt: "2026-12-01T17:01:00.000Z" },
      { turnId: older.id, conversationId: c.id, query: "ที่จอดรถนิสิตอยู่ที่ไหน", locale: "en", createdAt: "2026-12-01T16:59:00.000Z" },
    ]);
    // 17:00Z is midnight in Bangkok: the first row is 1 December there, the second 2 December.
    expect((await listUnanswered({ page: 1, from: "2026-12-02" })).data.map((row) => row.turnId)).toEqual([newer.id]);
    expect((await listUnanswered({ page: 1, to: "2026-12-01" })).data.map((row) => row.turnId)).toEqual([older.id]);
    expect((await listUnanswered({ page: 2 })).data).toEqual([]);
  });
});

describe("listConversations and getConversationForStaff (spec 3 §9)", () => {
  it("lists every conversation, newest message first, with its first question, its size and its flags", async () => {
    const owner = await prisma.user.create({ data: { email: "owner@example.com", name: "owner", emailVerified: true } });
    const quiet = await conversation({ lastMessageAt: at("2026-12-10T03:00:00Z") });
    await turn(quiet.id, { question: "ค่าเทอมเท่าไร", feedback: "UP" });
    const noisy = await conversation({ userId: owner.id, tokenHash: null, locale: "en", lastMessageAt: at("2026-12-12T03:00:00Z") });
    await turn(noisy.id, { question: "How do I register?", createdAt: at("2026-12-12T01:00:00Z"), feedback: "DOWN" });
    await turn(noisy.id, { outcome: "NO_ANSWER", answer: null, createdAt: at("2026-12-12T02:00:00Z") });
    await turn(noisy.id, { outcome: "ERROR", answer: null, createdAt: at("2026-12-12T03:00:00Z") });

    const list = await listConversations({ page: 1 });
    expect(list.meta.total).toBe(2);
    expect(list.data).toEqual([
      { id: noisy.id, title: "How do I register?", turns: 3, locale: "en", lastMessageAt: "2026-12-12T03:00:00.000Z", flags: { down: true, noAnswer: true, error: true } },
      { id: quiet.id, title: "ค่าเทอมเท่าไร", turns: 1, locale: "th", lastMessageAt: "2026-12-10T03:00:00.000Z", flags: { down: false, noAnswer: false, error: false } },
    ]);
    for (const flag of ["down", "noAnswer", "error"] as const) expect((await listConversations({ page: 1, flag })).data.map((row) => row.id), flag).toEqual([noisy.id]);
    expect(JSON.stringify(list)).not.toMatch(/userId|tokenHash|owner@example|"owner"/);
    expect(JSON.stringify(list)).not.toContain(owner.id);
    for (const row of list.data) expect(Object.keys(row).sort()).toEqual(["flags", "id", "lastMessageAt", "locale", "title", "turns"]);
    const unanswered = await listUnanswered({ page: 1 });
    expect(unanswered.data).toHaveLength(1);
    expect(Object.keys(unanswered.data[0]).sort()).toEqual(["conversationId", "createdAt", "locale", "query", "turnId"]);
    expect(JSON.stringify(unanswered)).not.toContain(owner.id);
  });

  it("shows a conversation turn by turn with what was searched, and never whose it is", async () => {
    const owner = await prisma.user.create({ data: { email: "owner@example.com", name: "owner", emailVerified: true } });
    const c = await conversation({ userId: owner.id, tokenHash: null });
    const first = await turn(c.id, { standaloneQuery: "ลงทะเบียนเรียนอย่างไร", createdAt: at("2026-12-12T01:00:00Z"), feedback: "DOWN" });
    await prisma.chatTurnSource.create({ data: { turnId: first.id, articleId: (await prisma.article.create({ data: { createdById: owner.id } })).id, locale: "th", title: "การลงทะเบียนเรียน", position: 1 } });
    await turn(c.id, { outcome: "NO_ANSWER", answer: null, question: "ที่จอดรถ", createdAt: at("2026-12-12T02:00:00Z") });

    const view = (await getConversationForStaff(c.id))!;
    expect(view).toMatchObject({ id: c.id, locale: "th" });
    expect(view.turns.map((t) => [t.question, t.outcome, t.standaloneQuery, t.feedback])).toEqual([
      ["ลงทะเบียนอย่างไร", "ANSWERED", "ลงทะเบียนเรียนอย่างไร", "DOWN"],
      ["ที่จอดรถ", "NO_ANSWER", null, null],
    ]);
    // The article of the source has no published translation: the title stays, the link does not.
    expect(view.turns[0].sources).toEqual([{ title: "การลงทะเบียนเรียน", url: null }]);
    expect(JSON.stringify(view)).not.toMatch(/userId|tokenHash|owner@example|"owner"/);
    expect(JSON.stringify(view)).not.toContain(owner.id);
    expect(Object.keys(view).sort()).toEqual(["createdAt", "id", "lastMessageAt", "locale", "turns"]);
    for (const t of view.turns) expect(Object.keys(t).sort()).toEqual(["answer", "createdAt", "feedback", "id", "outcome", "question", "sources", "standaloneQuery"]);
    expect(await getConversationForStaff(MISSING)).toBeNull();
    expect(await getConversationForStaff("not-an-id")).toBeNull();
  });
});

describe("GET /api/v1/admin/chat/* (spec 3 §2, §11)", () => {
  const routes = (id: string) =>
    [
      ["unanswered", (cookie?: string) => unansweredRoute(apiRequest("GET", `${BASE_API}/unanswered`, { cookie }))],
      ["conversations", (cookie?: string) => conversationsRoute(apiRequest("GET", `${BASE_API}/conversations`, { cookie }))],
      ["conversation", (cookie?: string) => conversationRoute(apiRequest("GET", `${BASE_API}/conversations/${id}`, { cookie }), ctx({ id }))],
    ] as const;

  it("answers 401 without a session and 403 to USER and STAFF, never cached", async () => {
    const c = await conversation();
    await turn(c.id);
    // signedIn creates <role>@example.com: one account per role for the whole test.
    const cookies = { USER: (await signedIn("USER")).cookie, STAFF: (await signedIn("STAFF")).cookie };
    for (const [name, call] of routes(c.id)) {
      const anonymous = await call();
      expect(anonymous.status, name).toBe(401);
      expect(anonymous.headers.get("cache-control"), name).toBe("no-store");
      for (const role of ["USER", "STAFF"] as const) {
        const res = await call(cookies[role]);
        expect(res.status, `${name} ${role}`).toBe(403);
        expect(res.headers.get("cache-control"), `${name} ${role}`).toBe("no-store");
      }
    }
  });

  it("answers SUPERVISOR and ADMIN, with the shapes of the services and no owner, never cached", async () => {
    const owner = await prisma.user.create({ data: { email: "owner@example.com", name: "owner", emailVerified: true } });
    const c = await conversation({ userId: owner.id, tokenHash: null });
    await turn(c.id, { outcome: "NO_ANSWER", answer: null });
    const anonymous = await conversation({ tokenHash: "b".repeat(64), lastMessageAt: at("2026-01-01T00:00:00Z") });
    await turn(anonymous.id, { outcome: "NO_ANSWER", answer: null, createdAt: at("2026-01-01T00:00:00Z") });
    for (const role of ["SUPERVISOR", "ADMIN"] as const) {
      const { cookie } = await signedIn(role);
      const [unanswered, conversations, one] = await Promise.all(routes(c.id).map(([, call]) => call(cookie)));
      expect([unanswered.status, conversations.status, one.status]).toEqual([200, 200, 200]);
      expect([unanswered, conversations, one].map((res) => res.headers.get("cache-control"))).toEqual(["no-store", "no-store", "no-store"]);
      const texts = await Promise.all([unanswered, conversations, one].map((res) => res.text()));
      expect(JSON.parse(texts[0]).meta).toMatchObject({ total: 2, perPage: 50 });
      expect(JSON.parse(texts[1]).data.map((row: { id: string }) => row.id)).toEqual([c.id, anonymous.id]);
      expect(JSON.parse(texts[2]).data.turns).toHaveLength(1);
      for (const [index, text] of texts.entries()) {
        expect(text, String(index)).not.toMatch(/userId|user_id|tokenHash|token_hash|owner@example|"owner"/);
        expect(text, String(index)).not.toContain(owner.id);
        expect(text, String(index)).not.toContain("b".repeat(64));
      }
    }
  });

  it("never fails on a hand-typed query string: a far year, a repeated page, an array flag, from after to", async () => {
    const c = await conversation();
    const t = await turn(c.id, { outcome: "NO_ANSWER", answer: null, createdAt: at("2026-12-05T03:00:00Z") });
    const { cookie } = await signedIn("SUPERVISOR");
    const unanswered = (query: string) => unansweredRoute(apiRequest("GET", `${BASE_API}/unanswered?${query}`, { cookie }));
    const conversations = (query: string) => conversationsRoute(apiRequest("GET", `${BASE_API}/conversations?${query}`, { cookie }));

    // A year outside 2000 to 2099 is ignored: the unfiltered list.
    const far = await unanswered("from=0000-01-01&to=9999-12-31");
    expect(far.status).toBe(200);
    expect((await body<Array<{ turnId: string }>>(far)).data.map((row) => row.turnId)).toEqual([t.id]);
    // The last of a repeated page wins; beyond the last page the API answers an empty page.
    const repeated = await unanswered("page=1&page=2");
    expect(repeated.status).toBe(200);
    expect(await body<unknown[]>(repeated)).toMatchObject({ data: [], meta: { page: 2, total: 1 } });
    // A day range that ends before it starts has nothing in it.
    const backwards = await unanswered("from=2026-12-10&to=2026-12-01");
    expect(backwards.status).toBe(200);
    expect((await body<unknown[]>(backwards)).data).toEqual([]);
    // `flag[]` is not `flag`: the unfiltered list.
    const array = await conversations("flag[]=down");
    expect(array.status).toBe(200);
    expect((await body<Array<{ id: string }>>(array)).data.map((row) => row.id)).toEqual([c.id]);
  });

  it("answers 404 for a conversation that does not exist, also to an ADMIN, never cached", async () => {
    const { cookie } = await signedIn("ADMIN");
    const res = await conversationRoute(apiRequest("GET", `${BASE_API}/conversations/${MISSING}`, { cookie }), ctx({ id: MISSING }));
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});

describe("getChatDraftSource (plan 3C decision 5)", () => {
  it("gives the searched question of a NO_ANSWER turn as one line, and nothing for any other turn", async () => {
    const c = await conversation();
    const searched = await turn(c.id, { outcome: "NO_ANSWER", answer: null, question: "แล้วที่จอดรถล่ะ", standaloneQuery: "ที่จอดรถนิสิต  อยู่ที่ไหน" });
    const asked = await turn(c.id, { outcome: "NO_ANSWER", answer: null, question: "หอพัก\nเปิดเมื่อไร", standaloneQuery: null });
    const answered = await turn(c.id);
    expect(await getChatDraftSource(searched.id)).toEqual({ turnId: searched.id, title: "ที่จอดรถนิสิต อยู่ที่ไหน" });
    expect(await getChatDraftSource(asked.id)).toEqual({ turnId: asked.id, title: "หอพัก เปิดเมื่อไร" });
    expect(await getChatDraftSource(answered.id)).toBeNull();
    expect(await getChatDraftSource(MISSING)).toBeNull();
    expect(await getChatDraftSource("not-an-id")).toBeNull();
  });

  it("caps the title at the article form's 500 UTF-16 units without splitting a character", async () => {
    const c = await conversation();
    const astral = await turn(c.id, { outcome: "NO_ANSWER", answer: null, question: "𝟘".repeat(300), standaloneQuery: null });
    const { title } = (await getChatDraftSource(astral.id))!;
    expect(title.length).toBeLessThanOrEqual(500);
    expect(title).toBe("𝟘".repeat(250));
    expect(title).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
  });
});

describe("getChatOverview (spec 3 §9)", () => {
  it("counts today against the budget and the last 7 days by outcome", async () => {
    await saveChatSettings({ chatEnabled: true, chatDailyLimit: 500 });
    const c = await conversation();
    const daysAgo = (n: number) => new Date(Date.now() - n * 24 * 60 * 60_000);
    await turn(c.id);
    await turn(c.id, { outcome: "NO_ANSWER", answer: null });
    await turn(c.id, { outcome: "ERROR", answer: null });
    await turn(c.id, { createdAt: daysAgo(3) });
    await turn(c.id, { outcome: "NO_ANSWER", answer: null, createdAt: daysAgo(6) });
    await turn(c.id, { createdAt: daysAgo(8) });
    expect(await getChatOverview()).toEqual({ enabled: true, today: 3, dailyLimit: 500, week: { total: 5, answered: 2, noAnswer: 2, from: firstDay() } });
  });

  it("cuts the week in Bangkok days, today and the six before, and its unanswered number is the total of the list it opens", async () => {
    const c = await conversation();
    const start = new Date(`${firstDay()}T00:00:00+07:00`).getTime();
    await turn(c.id, { outcome: "NO_ANSWER", answer: null, createdAt: new Date(start + 60_000) });
    await turn(c.id, { outcome: "NO_ANSWER", answer: null, createdAt: new Date(start - 60_000) });
    const overview = (await getChatOverview())!;
    expect(overview.week).toEqual({ total: 1, answered: 0, noAnswer: 1, from: firstDay() });
    expect((await listUnanswered({ page: 1, from: overview.week.from })).meta.total).toBe(overview.week.noAnswer);
  });

  it("reads zeros when nothing was asked, with the default budget while the chatbot is off", async () => {
    expect(await getChatOverview()).toEqual({ enabled: false, today: 0, dailyLimit: 2000, week: { total: 0, answered: 0, noAnswer: 0, from: firstDay() } });
  });
});

describe("POST /api/v1/admin/articles?fromChat=<turnId>: an article started from a chatbot question is a draft first", () => {
  const PUBLISHED = { th: { title: "หอพักเปิดเมื่อไร", content: "<p>ก</p>", status: "PUBLISHED" }, en: { title: "Dorms", content: "<p>e</p>", status: "PUBLISHED" } };
  const create = (cookie: string, turnId?: string) =>
    createArticleRoute(apiRequest("POST", turnId === undefined ? "/api/v1/admin/articles" : `/api/v1/admin/articles?fromChat=${turnId}`, { cookie, body: PUBLISHED }));
  const statuses = async (articleId: string) =>
    (await prisma.articleTranslation.findMany({ where: { articleId }, select: { locale: true, status: true, publishedAt: true } }))
      .map((row) => [row.locale, row.status, row.publishedAt])
      .sort((x, y) => String(x[0]).localeCompare(String(y[0])));

  beforeEach(async () => {
    await clearIndexQueue();
  });
  afterAll(async () => {
    await clearIndexQueue();
  });

  it("stores every language as DRAFT whatever the body says, queues no index job, and keeps no link to the turn", async () => {
    const c = await conversation();
    const t = await turn(c.id, { outcome: "NO_ANSWER", answer: null, question: "หอพักเปิดเมื่อไร" });
    for (const role of ["SUPERVISOR", "ADMIN"] as const) {
      const res = await create((await signedIn(role)).cookie, t.id);
      expect(res.status, role).toBe(201);
      const { data } = (await res.json()) as { data: { id: string } };
      expect(await statuses(data.id), role).toEqual([
        ["en", "DRAFT", null],
        ["th", "DRAFT", null],
      ]);
      const row = await prisma.article.findUniqueOrThrow({ where: { id: data.id }, include: { translations: true } });
      expect(JSON.stringify(row), role).not.toContain(t.id);
      expect(JSON.stringify(row), role).not.toContain(c.id);
    }
    expect(await queuedTranslationIds()).toEqual([]);
  });

  it("refuses STAFF with 403 before the turn is read: the same answer for a turn that exists and one that does not", async () => {
    const c = await conversation();
    const t = await turn(c.id, { outcome: "NO_ANSWER", answer: null });
    const { cookie } = await signedIn("STAFF");
    for (const id of [t.id, MISSING, "not-an-id"]) {
      const res = await create(cookie, id);
      expect(res.status, id).toBe(403);
      expect(((await res.json()) as { error: { code: string } }).error.code, id).toBe("FORBIDDEN");
    }
    expect(await prisma.article.count()).toBe(0);
  });

  it("answers 404, as the page does, for an answered, missing or malformed turn, and creates nothing", async () => {
    const c = await conversation();
    const answered = await turn(c.id);
    const { cookie } = await signedIn("ADMIN");
    for (const id of [answered.id, MISSING, "not-an-id", ""]) {
      const res = await create(cookie, id);
      expect(res.status, id).toBe(404);
    }
    expect(await prisma.article.count()).toBe(0);
  });

  it("publishes as before when the request carries no fromChat", async () => {
    const res = await create((await signedIn("STAFF")).cookie);
    expect(res.status).toBe(201);
    const { data } = (await res.json()) as { data: { id: string } };
    expect((await statuses(data.id)).map(([locale, status]) => [locale, status])).toEqual([
      ["en", "PUBLISHED"],
      ["th", "PUBLISHED"],
    ]);
    expect(await queuedTranslationIds()).toHaveLength(2);
  });
});
