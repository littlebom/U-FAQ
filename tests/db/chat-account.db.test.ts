import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { DELETE as deleteRoute } from "@/app/api/v1/account/chat/conversations/[id]/route";
import { GET as listRoute } from "@/app/api/v1/account/chat/conversations/route";
import { PUT as feedbackRoute } from "@/app/api/v1/public/chat/turns/[id]/feedback/route";
import { newToken } from "@/features/chat/_internal/ownership";
import { setFeedback } from "@/features/chat/server";
import { saveChatSettings } from "@/features/settings/server";
import { prisma } from "@/shared/lib/infra/prisma";
import { BASE } from "./auth-helpers";
import { apiRequest, ctx, resetContent, signedIn } from "./content-helpers";

const LIST = "/api/v1/account/chat/conversations";
const MISSING = "0b0f6f0e-0000-4000-8000-00000000dead";
const data = async <T>(res: Response) => ((await res.json()) as { data: T }).data;
const code = async (res: Response) => ((await res.json()) as { error: { code: string } }).error.code;

function feedback(turnId: string, body: unknown, opts: { cookie?: string; token?: string; origin?: string } = {}) {
  const headers: Record<string, string> = { origin: opts.origin ?? BASE, "content-type": "application/json" };
  if (opts.cookie) headers.cookie = opts.cookie;
  if (opts.token) headers["x-chat-token"] = opts.token;
  return feedbackRoute(new Request(`${BASE}/api/v1/public/chat/turns/${turnId}/feedback`, { method: "PUT", headers, body: JSON.stringify(body) }), ctx({ id: turnId }));
}

const conversation = (data: { userId?: string; tokenHash?: string; lastMessageAt?: Date; locale?: "th" | "en" } = {}) => prisma.chatConversation.create({ data: { locale: "th", ...data } });
const turn = (conversationId: string, data: Record<string, unknown> = {}) =>
  prisma.chatTurn.create({ data: { conversationId, question: "ลงทะเบียนเรียนอย่างไร", outcome: "ANSWERED", answer: "ทำที่เว็บทะเบียน", ...data } as never });
const feedbackOf = async (id: string) => (await prisma.chatTurn.findUniqueOrThrow({ where: { id } })).feedback;

beforeEach(async () => {
  await resetContent();
  await prisma.setting.deleteMany();
  await saveChatSettings({ chatEnabled: true, chatDailyLimit: 2000 });
});
afterAll(async () => {
  await prisma.setting.deleteMany();
  await prisma.$disconnect();
});

describe("PUT /api/v1/public/chat/turns/<id>/feedback (spec 3 §11)", () => {
  it("lets the holder of the token mark an answer, change the mark and take it back", async () => {
    const { token, hash } = newToken();
    const t = await turn((await conversation({ tokenHash: hash })).id);
    const up = await feedback(t.id, { feedback: "UP" }, { token });
    expect(up.status).toBe(200);
    expect(up.headers.get("cache-control")).toBe("no-store");
    expect(await data(up)).toEqual({ id: t.id, feedback: "UP" });
    expect(await feedbackOf(t.id)).toBe("UP");
    expect((await feedback(t.id, { feedback: "DOWN" }, { token })).status).toBe(200);
    expect(await feedbackOf(t.id)).toBe("DOWN");
    expect((await feedback(t.id, { feedback: null }, { token })).status).toBe(200);
    expect(await feedbackOf(t.id)).toBeNull();
  });

  it("answers NOT_FOUND, from the service itself, for a turn deleted between its read and the mark", async () => {
    const { token, hash } = newToken();
    const t = await turn((await conversation({ tokenHash: hash })).id);
    const read = prisma.chatTurn.findUnique.bind(prisma.chatTurn);
    // The sweep or the owner deletes the turn right after setFeedback has read it.
    const spy = vi.spyOn(prisma.chatTurn, "findUnique").mockImplementationOnce(((args: Parameters<typeof read>[0]) =>
      read(args).then(async (found) => {
        await prisma.chatTurn.delete({ where: { id: t.id } });
        return found;
      })) as never);
    try {
      await expect(setFeedback(t.id, "UP", { userId: null, token })).rejects.toMatchObject({ code: "NOT_FOUND", statusCode: 404 });
    } finally {
      spy.mockRestore();
    }
  });

  it("lets an account mark an answer of its own conversation", async () => {
    const { cookie, userId } = await signedIn("USER");
    const t = await turn((await conversation({ userId })).id);
    expect((await feedback(t.id, { feedback: "DOWN" }, { cookie })).status).toBe(200);
    expect(await feedbackOf(t.id)).toBe("DOWN");
  });

  it("answers 404 to anyone else, and 404 for a turn that does not exist", async () => {
    const { token, hash } = newToken();
    const anonymous = await turn((await conversation({ tokenHash: hash })).id);
    const owner = await prisma.user.create({ data: { email: "owner@example.com", name: "owner", emailVerified: true } });
    const owned = await turn((await conversation({ userId: owner.id })).id);
    const { cookie } = await signedIn("USER");

    const refused = await feedback(anonymous.id, { feedback: "UP" });
    expect(refused.status).toBe(404);
    expect(refused.headers.get("cache-control")).toBe("no-store");
    expect((await feedback(anonymous.id, { feedback: "UP" }, { token: newToken().token })).status).toBe(404);
    expect((await feedback(anonymous.id, { feedback: "UP" }, { token, cookie })).status).toBe(404);
    expect((await feedback(owned.id, { feedback: "UP" }, { cookie })).status).toBe(404);
    expect((await feedback(owned.id, { feedback: "UP" }, { token })).status).toBe(404);
    expect((await feedback(MISSING, { feedback: "UP" }, { token })).status).toBe(404);
    expect((await feedback("not-a-uuid", { feedback: "UP" }, { token })).status).toBe(404);
    expect(await feedbackOf(anonymous.id)).toBeNull();
    expect(await feedbackOf(owned.id)).toBeNull();
  });

  it("refuses a mark on a turn without an answer (409), a wrong body (422), another origin (403) and a chatbot that is off (404)", async () => {
    const { token, hash } = newToken();
    const c = await conversation({ tokenHash: hash });
    const none = await turn(c.id, { outcome: "NO_ANSWER", answer: null });
    const answered = await turn(c.id);
    const refused = await feedback(none.id, { feedback: "DOWN" }, { token });
    expect(refused.status).toBe(409);
    expect(await code(refused)).toBe("NOT_ANSWERED");
    expect((await feedback(answered.id, { feedback: "up" }, { token })).status).toBe(422);
    expect((await feedback(answered.id, { feedback: "UP" }, { token, origin: "https://evil.example" })).status).toBe(403);
    await saveChatSettings({ chatEnabled: false, chatDailyLimit: 2000 });
    expect((await feedback(answered.id, { feedback: "UP" }, { token })).status).toBe(404);
    expect(await feedbackOf(answered.id)).toBeNull();
  });
});

describe("/api/v1/account/chat/conversations (spec 3 §8, §10, §11)", () => {
  type Page = { items: Array<{ id: string; title: string; turns: number; locale: string; lastMessageAt: string }>; total: number; page: number; pageSize: number };

  it("answers 401 without a session, never cached", async () => {
    const list = await listRoute(apiRequest("GET", LIST));
    expect(list.status).toBe(401);
    expect(list.headers.get("cache-control")).toBe("no-store");
    const deleted = await deleteRoute(apiRequest("DELETE", `${LIST}/${MISSING}`), ctx({ id: MISSING }));
    expect(deleted.status).toBe(401);
    expect(deleted.headers.get("cache-control")).toBe("no-store");
  });

  it("lists the account's own conversations, newest first, named by their first question", async () => {
    const { cookie, userId } = await signedIn("USER");
    const older = await conversation({ userId, lastMessageAt: new Date("2026-12-01T03:00:00Z") });
    await turn(older.id, { question: "ค่าเทอมเท่าไร", createdAt: new Date("2026-12-01T02:00:00Z") });
    await turn(older.id, { question: "ชำระที่ไหน", createdAt: new Date("2026-12-01T03:00:00Z") });
    const newer = await conversation({ userId, locale: "en", lastMessageAt: new Date("2026-12-10T03:00:00Z") });
    await turn(newer.id, { question: "How do I register?" });
    const other = await prisma.user.create({ data: { email: "other@example.com", name: "other", emailVerified: true } });
    await turn((await conversation({ userId: other.id })).id);
    await turn((await conversation({ tokenHash: "a".repeat(64) })).id);

    const res = await listRoute(apiRequest("GET", LIST, { cookie }));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const page = await data<Page>(res);
    expect(page).toMatchObject({ total: 2, page: 1, pageSize: 20 });
    expect(page.items).toEqual([
      { id: newer.id, title: "How do I register?", turns: 1, locale: "en", lastMessageAt: "2026-12-10T03:00:00.000Z" },
      { id: older.id, title: "ค่าเทอมเท่าไร", turns: 2, locale: "th", lastMessageAt: "2026-12-01T03:00:00.000Z" },
    ]);
  });

  it("pages by 20, and refuses a page that is not a whole number from 1", async () => {
    const { cookie, userId } = await signedIn("USER");
    for (let i = 0; i < 21; i++) await turn((await conversation({ userId, lastMessageAt: new Date(Date.UTC(2026, 11, 1, 0, i)) })).id);
    expect((await data<Page>(await listRoute(apiRequest("GET", LIST, { cookie })))).items).toHaveLength(20);
    const second = await data<Page>(await listRoute(apiRequest("GET", `${LIST}?page=2`, { cookie })));
    expect(second).toMatchObject({ total: 21, page: 2 });
    expect(second.items).toHaveLength(1);
    expect((await data<Page>(await listRoute(apiRequest("GET", `${LIST}?page=9`, { cookie })))).items).toEqual([]);
    expect((await listRoute(apiRequest("GET", `${LIST}?page=0`, { cookie }))).status).toBe(422);
  });

  it("deletes the account's own conversation with its turns, and nothing of anyone else", async () => {
    const { cookie, userId } = await signedIn("USER");
    const mine = await conversation({ userId });
    await turn(mine.id);
    const other = await prisma.user.create({ data: { email: "other@example.com", name: "other", emailVerified: true } });
    const theirs = await conversation({ userId: other.id });
    const anonymous = await conversation({ tokenHash: "a".repeat(64) });

    expect((await deleteRoute(apiRequest("DELETE", `${LIST}/${theirs.id}`, { cookie }), ctx({ id: theirs.id }))).status).toBe(404);
    expect((await deleteRoute(apiRequest("DELETE", `${LIST}/${anonymous.id}`, { cookie }), ctx({ id: anonymous.id }))).status).toBe(404);
    const missing = await deleteRoute(apiRequest("DELETE", `${LIST}/${MISSING}`, { cookie }), ctx({ id: MISSING }));
    expect(missing.status).toBe(404);
    expect(missing.headers.get("cache-control")).toBe("no-store");
    expect((await deleteRoute(apiRequest("DELETE", `${LIST}/not-a-uuid`, { cookie }), ctx({ id: "not-a-uuid" }))).status).toBe(404);
    expect((await deleteRoute(apiRequest("DELETE", `${LIST}/${mine.id}`, { cookie, origin: "https://evil.example" }), ctx({ id: mine.id }))).status).toBe(403);
    expect(await prisma.chatConversation.count()).toBe(3);

    const gone = await deleteRoute(apiRequest("DELETE", `${LIST}/${mine.id}`, { cookie }), ctx({ id: mine.id }));
    expect(gone.status).toBe(200);
    expect(gone.headers.get("cache-control")).toBe("no-store");
    expect((await prisma.chatConversation.findMany()).map((row) => row.id).sort()).toEqual([theirs.id, anonymous.id].sort());
    expect(await prisma.chatTurn.count()).toBe(0);
  });

  it("still lists and deletes when the chatbot is off", async () => {
    const { cookie, userId } = await signedIn("USER");
    const mine = await conversation({ userId });
    await turn(mine.id);
    await saveChatSettings({ chatEnabled: false, chatDailyLimit: 2000 });
    expect((await data<Page>(await listRoute(apiRequest("GET", LIST, { cookie })))).total).toBe(1);
    expect((await deleteRoute(apiRequest("DELETE", `${LIST}/${mine.id}`, { cookie }), ctx({ id: mine.id }))).status).toBe(200);
  });
});
