import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));
// One question may take 30 s; the test of the time limit must not.
vi.mock("@/features/chat/_internal/constants", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/chat/_internal/constants")>()),
  TURN_TIMEOUT_MS: 300,
}));
// The counter itself, so that a test can see the key it is given or make it unreachable. Real unless a test says otherwise.
vi.mock("@/shared/lib/infra/rate-limit", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/lib/infra/rate-limit")>();
  return { ...actual, hitRateLimit: vi.fn(actual.hitRateLimit) };
});

import { GET as conversationRoute } from "@/app/api/v1/public/chat/conversations/[id]/route";
import { POST as messageRoute } from "@/app/api/v1/public/chat/messages/route";
import { GET as statusRoute } from "@/app/api/v1/public/chat/status/route";
import { checkChatLimit, turnsToday } from "@/features/chat/server";
import { indexTranslation } from "@/features/search/_internal/index.service";
import { saveChatSettings } from "@/features/settings/server";
import { setAiProviderForTests } from "@/shared/lib/ai/provider";
import { FOCUS_CLOSE, FOCUS_OPEN } from "@/shared/lib/ai/types";
import { logger } from "@/shared/lib/infra/logger";
import { prisma } from "@/shared/lib/infra/prisma";
import { hitRateLimit } from "@/shared/lib/infra/rate-limit";
import { BASE } from "./auth-helpers";
import { chatProvider } from "./chat-helpers";
import { ctx, resetContent, signedIn } from "./content-helpers";
import { article, staffUser } from "./search-helpers";

const { provider, state, reset } = chatProvider([/ลงทะเบียน|register/i, /ห้องสมุด|library/i]);
const MESSAGES = "/api/v1/public/chat/messages";
const MISSING = "0b0f6f0e-0000-4000-8000-00000000dead";
/** A fresh address per test, so the hourly counters of an earlier run do not interfere. */
const ip = () => `198.18.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;

type Opts = { cookie?: string; token?: string; from?: string; origin?: string | null };
function request(method: "GET" | "POST", path: string, body: unknown, opts: Opts = {}): Request {
  const headers: Record<string, string> = { "x-forwarded-for": opts.from ?? ip() };
  if (opts.cookie) headers.cookie = opts.cookie;
  if (opts.token) headers["x-chat-token"] = opts.token;
  const origin = opts.origin === undefined ? BASE : opts.origin;
  if (origin && method !== "GET") headers.origin = origin;
  if (body !== undefined) headers["content-type"] = "application/json";
  return new Request(`${BASE}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}
const send = (body: unknown, opts: Opts = {}) => messageRoute(request("POST", MESSAGES, body, opts));
const read = (id: string, opts: Opts = {}) => conversationRoute(request("GET", `/api/v1/public/chat/conversations/${id}`, undefined, opts), ctx({ id }));
const data = async <T>(res: Response) => ((await res.json()) as { data: T }).data;
const code = async (res: Response) => ((await res.json()) as { error: { code: string } }).error.code;
const hit = vi.mocked(hitRateLimit);
/** Midnight in Bangkok today, as SQL (the cut of the daily budget). */
const CUT = "date_trunc('day', now() AT TIME ZONE 'Asia/Bangkok') AT TIME ZONE 'Asia/Bangkok'";
/** Moves a turn's created_at to a time computed by the database. */
const createdAt = (id: string, sql: string) => prisma.$executeRawUnsafe(`UPDATE chat_turns SET created_at = ${sql} WHERE id = $1::uuid`, id);

type Sent = { conversationId: string; token?: string; turn: { id: string; question: string; outcome: string; answer: string | null; sources: Array<{ title: string; url: string | null }>; feedback: null } };

let staff: string;
async function indexed(raw: Record<string, unknown>) {
  const made = await article(staff, raw);
  await indexTranslation(made.th);
  if (made.en) await indexTranslation(made.en);
  return made;
}
const registration = () => indexed({ th: { title: "การลงทะเบียนเรียน", content: "<p>ลงทะเบียนได้ที่เว็บทะเบียน</p>", status: "PUBLISHED" } });
const slugOf = async (translationId: string) => (await prisma.articleTranslation.findUniqueOrThrow({ where: { id: translationId } })).slug;

beforeAll(() => setAiProviderForTests(provider));
beforeEach(async () => {
  await resetContent();
  await prisma.setting.deleteMany();
  await prisma.$executeRawUnsafe(`TRUNCATE "ai_usage"`);
  await saveChatSettings({ chatEnabled: true, chatDailyLimit: 2000 });
  reset();
  staff = await staffUser();
});
afterAll(async () => {
  setAiProviderForTests(null);
  await prisma.setting.deleteMany();
  await prisma.$disconnect();
});

describe("POST /api/v1/public/chat/messages: the answer (spec 3 §5)", () => {
  it("answers a first, short message from a published article, with its source, without a rewrite", async () => {
    const made = await registration();
    const res = await send({ locale: "th", message: "ลงทะเบียนเรียนอย่างไร" });
    expect(res.status).toBe(201);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const sent = await data<Sent>(res);
    expect(sent.turn).toMatchObject({ question: "ลงทะเบียนเรียนอย่างไร", outcome: "ANSWERED", answer: "ลงทะเบียนได้ที่เว็บทะเบียน", feedback: null });
    expect(sent.turn.sources).toEqual([{ title: "การลงทะเบียนเรียน", url: `/th/a/${encodeURIComponent(await slugOf(made.th))}` }]);
    expect(sent.token).toMatch(/^[A-Za-z0-9_-]{43}$/);

    expect(state.calls).toHaveLength(1);
    expect(state.calls[0]).toMatchObject({ json: true, feature: "CHAT", timeoutMs: 25_000 });
    expect(state.calls[0].prompt).toContain("[1] การลงทะเบียนเรียน");
    expect(state.calls[0].prompt.endsWith(`${FOCUS_OPEN}ลงทะเบียนเรียนอย่างไร${FOCUS_CLOSE}`)).toBe(true);

    const row = await prisma.chatTurn.findUniqueOrThrow({ where: { id: sent.turn.id }, include: { sources: true, conversation: true } });
    expect(row).toMatchObject({ standaloneQuery: "ลงทะเบียนเรียนอย่างไร", outcome: "ANSWERED", answer: "ลงทะเบียนได้ที่เว็บทะเบียน" });
    expect(row.sources).toEqual([{ turnId: row.id, articleId: made.id, locale: "th", title: "การลงทะเบียนเรียน", position: 1 }]);
    expect(row.conversation).toMatchObject({ userId: null, locale: "th" });
    expect(row.conversation.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.conversation.tokenHash).not.toBe(sent.token);

    const usage = await prisma.aiUsage.findMany({ where: { feature: { in: ["CHAT", "EMBED_QUERY"] } }, orderBy: { feature: "asc" } });
    expect(usage.map((entry) => entry.feature).sort()).toEqual(["CHAT", "EMBED_QUERY"]);
  });

  it("says NO_ANSWER without asking the model when no article is about the question", async () => {
    await registration();
    const sent = await data<Sent>(await send({ locale: "th", message: "ที่จอดรถอยู่ตรงไหน" }));
    expect(sent.turn).toMatchObject({ outcome: "NO_ANSWER", answer: null, sources: [] });
    expect(state.calls).toHaveLength(0);
    expect(await prisma.chatTurn.count({ where: { outcome: "NO_ANSWER" } })).toBe(1);
  });

  it("says NO_ANSWER for a one-letter question without a search or a model call", async () => {
    await registration();
    const sent = await data<Sent>(await send({ locale: "th", message: "ก" }));
    expect(sent.turn.outcome).toBe("NO_ANSWER");
    expect(state.calls).toHaveLength(0);
    expect(state.embed.embedded.filter((text) => text === "ก")).toHaveLength(0);
  });

  it("says NO_ANSWER when the model cannot answer or cites nothing it was given", async () => {
    await registration();
    state.answer = JSON.stringify({ answerable: false, answer: "", sources: [] });
    expect((await data<Sent>(await send({ locale: "th", message: "ลงทะเบียนวันไหน" }))).turn).toMatchObject({ outcome: "NO_ANSWER", answer: null, sources: [] });
    state.answer = JSON.stringify({ answerable: true, answer: "ตอบเอง", sources: [9] });
    expect((await data<Sent>(await send({ locale: "th", message: "ลงทะเบียนวันไหน" }))).turn).toMatchObject({ outcome: "NO_ANSWER", answer: null, sources: [] });
    expect(await prisma.chatTurnSource.count()).toBe(0);
  });

  it("stores an ERROR turn when the model's reply is not usable, when the model fails and when the search fails", async () => {
    await registration();
    state.answer = "ลงทะเบียนได้ที่เว็บทะเบียน";
    expect((await data<Sent>(await send({ locale: "th", message: "ลงทะเบียนวันไหน" }))).turn).toMatchObject({ outcome: "ERROR", answer: null, sources: [] });
    state.failing = true;
    expect((await data<Sent>(await send({ locale: "th", message: "ลงทะเบียนวันไหน" }))).turn.outcome).toBe("ERROR");
    state.failing = false;
    state.embed.failing = true;
    expect((await data<Sent>(await send({ locale: "th", message: "ลงทะเบียนวันไหน" }))).turn.outcome).toBe("ERROR");
    const rows = await prisma.chatTurn.findMany();
    expect(rows.map((row) => row.outcome)).toEqual(["ERROR", "ERROR", "ERROR"]);
    expect(rows.every((row) => row.answer === null && row.standaloneQuery === "ลงทะเบียนวันไหน")).toBe(true);
  });

  it("stores an ERROR turn when the pipeline runs out of time", async () => {
    await registration();
    state.hang = true;
    const res = await send({ locale: "th", message: "ลงทะเบียนวันไหน" });
    expect(res.status).toBe(201);
    expect((await data<Sent>(res)).turn.outcome).toBe("ERROR");
  });

  it("cites each article once, in the order of its first passage", async () => {
    const first = await indexed({ th: { title: "การลงทะเบียนเรียน", content: "<h2>ขั้นตอน</h2><p>ลงทะเบียนที่เว็บ</p><h2>กำหนดการ</h2><p>ลงทะเบียนเดือนสิงหาคม</p>", status: "PUBLISHED" } });
    const second = await indexed({ th: { title: "ลงทะเบียนสาย", content: "<p>ลงทะเบียนสายมีค่าปรับ</p>", status: "PUBLISHED" } });
    state.answer = JSON.stringify({ answerable: true, answer: "ก", sources: [3, 2, 1] });
    const sent = await data<Sent>(await send({ locale: "th", message: "ลงทะเบียนอย่างไร" }));
    expect(sent.turn.outcome).toBe("ANSWERED");
    const sources = await prisma.chatTurnSource.findMany({ where: { turnId: sent.turn.id }, orderBy: { position: "asc" } });
    expect(sources.map((source) => source.position)).toEqual([1, 2]);
    expect(new Set(sources.map((source) => source.articleId))).toEqual(new Set([first.id, second.id]));
  });
});

describe("POST /api/v1/public/chat/messages: when saving or linking fails", () => {
  it("does not put the question in a log when saving fails", async () => {
    await registration();
    const question = "ลงทะเบียนเรียนอย่างไร";
    // Only the save of the turn fails: the search runs in a transaction too.
    const original = prisma.$transaction.bind(prisma);
    const saving = vi.spyOn(prisma, "$transaction").mockImplementation(((arg: unknown, options?: unknown) =>
      typeof arg === "function" && String(arg).includes("chatTurn.create")
        ? Promise.reject(new Error(`Invalid invocation data: { question: '${question}' }`))
        : (original as (a: unknown, o?: unknown) => Promise<unknown>)(arg, options)) as typeof prisma.$transaction);
    const logged = (["debug", "info", "warn", "error"] as const).map((level) => vi.spyOn(logger, level));
    try {
      const res = await send({ locale: "th", message: question });
      expect(res.status).toBe(500);
      expect(await res.text()).not.toContain(question);
      const lines = logged.flatMap((spy) => spy.mock.calls.map((args) => JSON.stringify(args)));
      expect(lines.length).toBeGreaterThan(0);
      for (const line of lines) expect(line).not.toContain(question);
      expect(saving.mock.calls.some(([arg]) => String(arg).includes("chatTurn.create"))).toBe(true);
    } finally {
      saving.mockRestore();
      for (const spy of logged) spy.mockRestore();
    }
    expect(await prisma.chatTurn.count()).toBe(0);
  });

  it("answers 404 when the conversation was deleted while the question was being answered", async () => {
    await registration();
    const first = await data<Sent>(await send({ locale: "th", message: "ลงทะเบียนเรียนอย่างไร" }));
    state.beforeReply = async () => {
      await prisma.chatConversation.deleteMany({ where: { id: first.conversationId } });
    };
    const res = await send({ conversationId: first.conversationId, locale: "th", message: "แล้วต่างชาติล่ะ" }, { token: first.token });
    expect(res.status).toBe(404);
    expect(await prisma.chatTurn.count()).toBe(0);
  });

  it("still answers when the link of a source cannot be built", async () => {
    await registration();
    const original = prisma.$queryRaw.bind(prisma);
    // Only the query of the sources' slugs fails: the daily count and the search use $queryRaw too.
    const slugs = vi.spyOn(prisma, "$queryRaw").mockImplementation(((strings: TemplateStringsArray, ...values: unknown[]) =>
      strings.join("").includes("AS locale, t.slug") ? Promise.reject(new Error("the database went away")) : original(strings, ...values)) as typeof prisma.$queryRaw);
    try {
      const res = await send({ locale: "th", message: "ลงทะเบียนเรียนอย่างไร" });
      expect(res.status).toBe(201);
      const sent = await data<Sent>(res);
      expect(sent.turn).toMatchObject({ outcome: "ANSWERED", answer: "ลงทะเบียนได้ที่เว็บทะเบียน" });
      expect(sent.turn.sources).toEqual([{ title: "การลงทะเบียนเรียน", url: null }]);
      expect(slugs.mock.calls.some(([strings]) => (strings as TemplateStringsArray).join("").includes("AS locale, t.slug"))).toBe(true);
    } finally {
      slugs.mockRestore();
    }
    expect(await prisma.chatTurn.count({ where: { outcome: "ANSWERED" } })).toBe(1);
  });
});

describe("POST /api/v1/public/chat/messages: a conversation (spec 3 §5 step 2, §6)", () => {
  it("rewrites a follow-up with the conversation, searches the rewritten question and stores it", async () => {
    await registration();
    const first = await data<Sent>(await send({ locale: "th", message: "ลงทะเบียนเรียนอย่างไร" }));
    reset();
    const res = await send({ conversationId: first.conversationId, locale: "en", message: "แล้วต่างชาติล่ะ" }, { token: first.token });
    expect(res.status).toBe(201);
    const second = await data<Sent>(res);
    expect(second.conversationId).toBe(first.conversationId);
    expect(second.token).toBeUndefined();
    expect(second.turn.outcome).toBe("ANSWERED");

    expect(state.calls).toHaveLength(2);
    expect(state.calls[0].json).toBeFalsy();
    expect(state.calls[0]).toMatchObject({ feature: "CHAT" });
    expect(state.calls[0].prompt).toContain("User: ลงทะเบียนเรียนอย่างไร");
    expect(state.calls[0].prompt).toContain("Assistant: ลงทะเบียนได้ที่เว็บทะเบียน");
    expect(state.calls[0].prompt.endsWith(`${FOCUS_OPEN}แล้วต่างชาติล่ะ${FOCUS_CLOSE}`)).toBe(true);
    expect(state.calls[1].prompt.endsWith(`${FOCUS_OPEN}นิสิตต่างชาติลงทะเบียนอย่างไร${FOCUS_CLOSE}`)).toBe(true);
    expect(state.embed.embedded).toContain("นิสิตต่างชาติลงทะเบียนอย่างไร");

    const row = await prisma.chatTurn.findUniqueOrThrow({ where: { id: second.turn.id }, include: { conversation: true } });
    expect(row).toMatchObject({ question: "แล้วต่างชาติล่ะ", standaloneQuery: "นิสิตต่างชาติลงทะเบียนอย่างไร" });
    // The conversation keeps the language it started in, whatever a later request says.
    expect(row.conversation.locale).toBe("th");
    expect(await prisma.chatConversation.count()).toBe(1);
  });

  it("rewrites a first message that is longer than a search question", async () => {
    await registration();
    const long = `ลงทะเบียน ${"ก".repeat(250)}`;
    const sent = await data<Sent>(await send({ locale: "th", message: long }));
    expect(state.calls[0].json).toBeFalsy();
    expect((await prisma.chatTurn.findUniqueOrThrow({ where: { id: sent.turn.id } })).standaloneQuery).toBe("นิสิตต่างชาติลงทะเบียนอย่างไร");
  });

  it("answers 404 to a wrong token, no token, an unknown conversation and a signed-in caller holding the token", async () => {
    await registration();
    const first = await data<Sent>(await send({ locale: "th", message: "ลงทะเบียนเรียนอย่างไร" }));
    const body = { conversationId: first.conversationId, locale: "th", message: "แล้วต่างชาติล่ะ" };
    expect((await send(body, { token: "A".repeat(43) })).status).toBe(404);
    expect((await send(body)).status).toBe(404);
    expect((await send({ ...body, conversationId: MISSING }, { token: first.token })).status).toBe(404);
    const { cookie } = await signedIn("USER");
    expect((await send(body, { token: first.token, cookie })).status).toBe(404);
    expect(await prisma.chatTurn.count()).toBe(1);
  });

  it("gives a signed-in person a conversation of their account, without a token, that no one else continues", async () => {
    await registration();
    const { cookie, userId } = await signedIn("USER");
    const first = await data<Sent>(await send({ locale: "th", message: "ลงทะเบียนเรียนอย่างไร" }, { cookie }));
    expect(first.token).toBeUndefined();
    expect(await prisma.chatConversation.findUniqueOrThrow({ where: { id: first.conversationId } })).toMatchObject({ userId, tokenHash: null });

    const body = { conversationId: first.conversationId, locale: "th", message: "แล้วต่างชาติล่ะ" };
    expect((await send(body, { cookie })).status).toBe(201);
    expect((await send(body)).status).toBe(404);
    const other = await prisma.user.create({ data: { email: "other@example.com", name: "other", emailVerified: true } });
    const theirs = await prisma.chatConversation.create({ data: { locale: "th", userId: other.id } });
    expect((await send({ ...body, conversationId: theirs.id }, { cookie })).status).toBe(404);
  });

  it("takes 20 questions in a conversation and refuses the 21st with 409; ERROR turns do not count", async () => {
    const { token, hash } = (await import("@/features/chat/_internal/ownership")).newToken();
    const conversation = await prisma.chatConversation.create({ data: { locale: "th", tokenHash: hash } });
    const turn = (outcome: "NO_ANSWER" | "ERROR") => ({ conversationId: conversation.id, question: "ที่จอดรถ", outcome });
    await prisma.chatTurn.createMany({ data: [...Array.from({ length: 19 }, () => turn("NO_ANSWER")), ...Array.from({ length: 5 }, () => turn("ERROR"))] });
    const body = { conversationId: conversation.id, locale: "th", message: "ที่จอดรถอยู่ตรงไหน" };
    expect((await send(body, { token })).status).toBe(201);
    const full = await send(body, { token });
    expect(full.status).toBe(409);
    expect(await code(full)).toBe("CONVERSATION_FULL");
    expect((await data<{ full: boolean; turns: unknown[] }>(await read(conversation.id, { token }))).full).toBe(true);
  });
});

describe("POST /api/v1/public/chat/messages: refusals (spec 3 §5 step 1, §7)", () => {
  it("answers 404 CHAT_DISABLED when the chatbot is off, before it reads the body", async () => {
    await saveChatSettings({ chatEnabled: false, chatDailyLimit: 2000 });
    const res = await send({ nonsense: true });
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await code(res)).toBe("CHAT_DISABLED");
  });

  it("refuses a message with a NUL character (422) before any search or model call, and stores nothing", async () => {
    await registration();
    const message = "ลงทะเบียน\u0000เรียนอย่างไร";
    const res = await send({ locale: "th", message });
    expect(res.status).toBe(422);
    expect(await code(res)).toBe("VALIDATION_ERROR");
    expect(state.calls).toHaveLength(0);
    expect(state.embed.embedded.filter((text) => text.includes("\u0000"))).toHaveLength(0);
    expect(await prisma.chatTurn.count()).toBe(0);
    expect(await prisma.chatConversation.count()).toBe(0);
  });

  it("refuses a wrong body (422), a body that is not JSON (400) and another origin (403), and writes nothing", async () => {
    expect((await send({ locale: "th", message: "  " })).status).toBe(422);
    expect((await send({ locale: "th", message: "ก".repeat(501) })).status).toBe(422);
    expect((await send({ locale: "th", message: "ก", extra: 1 })).status).toBe(422);
    expect((await messageRoute(new Request(`${BASE}${MESSAGES}`, { method: "POST", headers: { origin: BASE, "content-type": "application/json" }, body: "{" }))).status).toBe(400);
    expect((await send({ locale: "th", message: "ลงทะเบียน" }, { origin: "https://evil.example" })).status).toBe(403);
    expect(await prisma.chatConversation.count()).toBe(0);
    expect(state.calls).toHaveLength(0);
  });

  it("refuses the 21st question in an hour from one address with 429 and Retry-After, and not a signed-in person at that address", async () => {
    const from = ip();
    for (let i = 0; i < 20; i++) expect((await send({ locale: "th", message: "ที่จอดรถอยู่ตรงไหน" }, { from })).status, String(i)).toBe(201);
    const limited = await send({ locale: "th", message: "ที่จอดรถอยู่ตรงไหน" }, { from });
    expect(limited.status).toBe(429);
    expect(limited.headers.get("cache-control")).toBe("no-store");
    expect(await code(limited)).toBe("RATE_LIMITED");
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(await prisma.chatTurn.count()).toBe(20);
    const { cookie } = await signedIn("USER");
    expect((await send({ locale: "th", message: "ที่จอดรถอยู่ตรงไหน" }, { from, cookie })).status).toBe(201);
  });

  it("counts a signed-in person per account: 40 an hour, whatever the address", async () => {
    // A fresh account id per run: its counter starts at zero.
    const caller = { userId: randomUUID(), ip: ip() };
    for (let i = 0; i < 40; i++) expect((await checkChatLimit({ ...caller, ip: ip() })).allowed, String(i)).toBe(true);
    expect((await checkChatLimit(caller)).allowed).toBe(false);
  });

  it("closes for the day at the daily limit, counting every turn since midnight in Bangkok and none before", async () => {
    await saveChatSettings({ chatEnabled: true, chatDailyLimit: 2 });
    const conversation = await prisma.chatConversation.create({ data: { locale: "th", tokenHash: "a".repeat(64) } });
    const turn = { conversationId: conversation.id, question: "ที่จอดรถ", outcome: "ERROR" as const };
    // A minute before midnight in Bangkok: yesterday, not counted.
    await createdAt((await prisma.chatTurn.create({ data: turn })).id, `${CUT} - interval '1 minute'`);
    await prisma.chatTurn.create({ data: turn });
    expect(await data(await statusRoute())).toEqual({ enabled: true, available: true });
    expect((await send({ locale: "th", message: "ที่จอดรถอยู่ตรงไหน" })).status).toBe(201);

    const closed = await send({ locale: "th", message: "ที่จอดรถอยู่ตรงไหน" });
    expect(closed.status).toBe(503);
    expect(await code(closed)).toBe("CHAT_BUDGET_REACHED");
    expect(await data(await statusRoute())).toEqual({ enabled: true, available: false });
    expect(await prisma.chatTurn.count()).toBe(3);
  });
});

describe("the day of the daily budget and the counter (spec 3 §7)", () => {
  it("counts a turn a minute after midnight in Bangkok and not one a minute before", async () => {
    const conversation = await prisma.chatConversation.create({ data: { locale: "th", tokenHash: "b".repeat(64) } });
    const turn = { conversationId: conversation.id, question: "ที่จอดรถ", outcome: "ERROR" as const };
    await createdAt((await prisma.chatTurn.create({ data: turn })).id, `${CUT} - interval '1 minute'`);
    // In the first minute of the Bangkok day "a minute after the cut" is still to come: now() is then the latest time there is.
    await createdAt((await prisma.chatTurn.create({ data: turn })).id, `LEAST(${CUT} + interval '1 minute', now())`);
    expect(await turnsToday()).toBe(1);
  });

  it("answers 503 LIMIT_UNAVAILABLE with Retry-After when the counter cannot be reached, without asking the model or storing", async () => {
    await registration();
    hit.mockResolvedValueOnce({ allowed: false, retryAfterSec: 30, unavailable: true });
    const res = await send({ locale: "th", message: "ลงทะเบียนเรียนอย่างไร" });
    expect(res.status).toBe(503);
    expect(await code(res)).toBe("LIMIT_UNAVAILABLE");
    expect(res.headers.get("retry-after")).toBe("30");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(hit).toHaveBeenCalledWith(expect.objectContaining({ onUnavailable: "deny" }));
    expect(state.calls).toHaveLength(0);
    expect(await prisma.chatTurn.count()).toBe(0);
    expect(await prisma.chatConversation.count()).toBe(0);
  });

  it("counts a request without a trustworthy address under the one shared key", async () => {
    // In production a request without the client-IP header has no address (development falls back to 127.0.0.1).
    vi.stubEnv("NODE_ENV", "production");
    hit.mockClear();
    // Allowed, so that runs within the hour do not share a real counter of 20.
    hit.mockResolvedValueOnce({ allowed: true });
    try {
      const res = await messageRoute(
        new Request(`${BASE}${MESSAGES}`, { method: "POST", headers: { origin: BASE, "content-type": "application/json" }, body: JSON.stringify({ locale: "th", message: "ที่จอดรถอยู่ตรงไหน" }) }),
      );
      expect(res.status).toBe(201);
    } finally {
      vi.unstubAllEnvs();
    }
    expect(hit).toHaveBeenCalledTimes(1);
    expect(hit.mock.calls[0][0]).toMatchObject({ key: "chat:no-trusted-ip", onUnavailable: "deny" });
  });
});

describe("GET /api/v1/public/chat/status and /conversations/<id> (spec 3 §7, §11)", () => {
  it("says off when the chatbot is off, and never a number; never cached", async () => {
    const on = await statusRoute();
    expect(on.status).toBe(200);
    expect(on.headers.get("cache-control")).toBe("no-store");
    await saveChatSettings({ chatEnabled: false, chatDailyLimit: 2000 });
    const off = await statusRoute();
    expect(off.headers.get("cache-control")).toBe("no-store");
    expect(await data(off)).toEqual({ enabled: false, available: false });
  });

  it("gives the owner the whole conversation, oldest first, and 404 to anyone else", async () => {
    await registration();
    const first = await data<Sent>(await send({ locale: "th", message: "ลงทะเบียนเรียนอย่างไร" }));
    await send({ conversationId: first.conversationId, locale: "th", message: "ที่จอดรถอยู่ตรงไหน" }, { token: first.token });
    const res = await read(first.conversationId, { token: first.token });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const view = await data<{ id: string; locale: string; full: boolean; turns: Array<Sent["turn"]> }>(res);
    expect(view).toMatchObject({ id: first.conversationId, locale: "th", full: false });
    expect(view.turns.map((turn) => turn.question)).toEqual(["ลงทะเบียนเรียนอย่างไร", "ที่จอดรถอยู่ตรงไหน"]);
    expect(view.turns[0].sources).toHaveLength(1);
    expect(JSON.stringify(view)).not.toMatch(/tokenHash|userId|standalone/i);

    const missing = await read(first.conversationId);
    expect(missing.status).toBe(404);
    expect(missing.headers.get("cache-control")).toBe("no-store");
    expect((await read(first.conversationId, { token: "A".repeat(43) })).status).toBe(404);
    expect((await read(MISSING, { token: first.token })).status).toBe(404);
    expect((await read("not-an-id", { token: first.token })).status).toBe(404);
  });

  it("keeps the title of a source whose article is no longer published, without a link", async () => {
    const made = await registration();
    const first = await data<Sent>(await send({ locale: "th", message: "ลงทะเบียนเรียนอย่างไร" }));
    await prisma.articleTranslation.update({ where: { id: made.th }, data: { status: "DRAFT", title: "ชื่อใหม่ที่ยังไม่เผยแพร่" } });
    const view = await data<{ turns: Array<Sent["turn"]> }>(await read(first.conversationId, { token: first.token }));
    expect(view.turns[0].sources).toEqual([{ title: "การลงทะเบียนเรียน", url: null }]);
  });

  it("answers 404 for a conversation when the chatbot is off", async () => {
    await registration();
    const first = await data<Sent>(await send({ locale: "th", message: "ลงทะเบียนเรียนอย่างไร" }));
    await saveChatSettings({ chatEnabled: false, chatDailyLimit: 2000 });
    expect((await read(first.conversationId, { token: first.token })).status).toBe(404);
  });
});
