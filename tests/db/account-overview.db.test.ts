import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/next-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("better-auth/next-js")>()),
  nextCookies: () => ({ id: "next-cookies" }),
}));

import { loadAccountOverview } from "@/app/[locale]/account/overview";
import { memberSince } from "@/features/auth/server";
import { prisma } from "@/shared/lib/infra/prisma";
import { resetContent } from "./content-helpers";

const person = (email: string) => prisma.user.create({ data: { email, name: email.split("@")[0], emailVerified: true } });
let at = Date.UTC(2026, 10, 1);
/** Each call is one minute newer than the last: "newest first" has a known order. */
const later = () => new Date((at += 60_000));
const question = (userId: string | null, title: string, status: string, askerEmail = "someone@example.com") =>
  prisma.question.create({
    data: { userId, status, locale: "th", title, body: "ต้องใช้เอกสารอะไรบ้าง", askerName: "สมชาย", askerEmail, verifiedAt: new Date(), createdAt: later() } as never,
  });
const conversation = async (userId: string | null, firstQuestion: string) => {
  const row = await prisma.chatConversation.create({ data: { userId, locale: "th", lastMessageAt: later() } });
  await prisma.chatTurn.create({ data: { conversationId: row.id, question: firstQuestion, outcome: "ANSWERED", answer: "ทำที่เว็บทะเบียน" } });
  return row;
};

beforeEach(async () => {
  await resetContent();
  vi.restoreAllMocks();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("loadAccountOverview (the account page's numbers and lists)", () => {
  it("counts the account's questions and conversations and lists the three newest of each", async () => {
    const me = await person("me@example.com");
    await question(me.id, "q1", "ANSWERED");
    await question(me.id, "q2", "IN_REVIEW");
    await question(me.id, "q3", "CLOSED");
    await question(me.id, "q4", "ANSWERED");
    for (const n of [1, 2, 3, 4]) await conversation(me.id, `c${n}`);

    const overview = await loadAccountOverview(me, { chat: true });

    expect(overview.questions).toMatchObject({ ok: true, value: { asked: 4, answered: 2 } });
    if (!overview.questions.ok) throw new Error("questions not read");
    expect(overview.questions.value.recent.map((row) => [row.title, row.status])).toEqual([
      ["q4", "ANSWERED"],
      ["q3", "CLOSED"],
      // IN_REVIEW is the desk's business: the asker reads "received".
      ["q2", "RECEIVED"],
    ]);
    expect(overview.conversations).toMatchObject({ ok: true, value: { total: 4 } });
    if (!overview.conversations?.ok) throw new Error("conversations not read");
    expect(overview.conversations.value.recent.map((row) => row.title)).toEqual(["c4", "c3", "c2"]);
  });

  it("answers zeros and empty lists for an account with nothing", async () => {
    const me = await person("me@example.com");
    expect(await loadAccountOverview(me, { chat: true })).toEqual({
      questions: { ok: true, value: { asked: 0, answered: 0, recent: [] } },
      conversations: { ok: true, value: { total: 0, recent: [] } },
    });
  });

  it("never shows another account's questions or conversations", async () => {
    const me = await person("me@example.com");
    const other = await person("other@example.com");
    await question(other.id, "theirs", "ANSWERED", "other@example.com");
    // Asked without signing in from the other address: never claimed by this account.
    await question(null, "anonymous", "ANSWERED", "other@example.com");
    await conversation(other.id, "their chat");
    await conversation(null, "a visitor's chat");
    await question(me.id, "mine", "OPEN", "me@example.com");

    const overview = await loadAccountOverview(me, { chat: true });

    expect(overview.questions).toEqual({ ok: true, value: { asked: 1, answered: 0, recent: [expect.objectContaining({ title: "mine" })] } });
    expect(overview.conversations).toEqual({ ok: true, value: { total: 0, recent: [] } });
  });

  it("first binds the questions asked from the account's own address, as the My questions page does", async () => {
    const me = await person("me@example.com");
    await question(null, "asked before signing in", "ANSWERED", "me@example.com");
    const overview = await loadAccountOverview(me, { chat: false });
    expect(overview.questions).toMatchObject({ ok: true, value: { asked: 1, answered: 1, recent: [{ title: "asked before signing in" }] } });
  });

  it("binds an address that differs only in case, and nothing for an account whose email is not verified", async () => {
    // The account's address in capitals; a question's address is stored lowercase.
    const me = await person("Me@Example.COM");
    await question(null, "asked in capitals", "OPEN", "me@example.com");
    expect((await loadAccountOverview(me, { chat: false })).questions).toMatchObject({ ok: true, value: { asked: 1 } });

    const unverified = await prisma.user.create({ data: { email: "new@example.com", name: "new", emailVerified: false } });
    await question(null, "not proven", "OPEN", "new@example.com");
    expect(await loadAccountOverview(unverified, { chat: false })).toEqual({ questions: { ok: true, value: { asked: 0, answered: 0, recent: [] } }, conversations: null });
    expect(await prisma.question.count({ where: { userId: unverified.id } })).toBe(0);
  });

  it("does not read conversations while the chatbot is off", async () => {
    const me = await person("me@example.com");
    await conversation(me.id, "c1");
    const count = vi.spyOn(prisma.chatConversation, "count");
    const findMany = vi.spyOn(prisma.chatConversation, "findMany");
    const overview = await loadAccountOverview(me, { chat: false });
    expect(overview.conversations).toBeNull();
    expect(count).not.toHaveBeenCalled();
    expect(findMany).not.toHaveBeenCalled();
  });

  it("keeps the other list when one cannot be read", async () => {
    const me = await person("me@example.com");
    await question(me.id, "q1", "OPEN");
    await conversation(me.id, "c1");
    vi.spyOn(prisma.chatConversation, "findMany").mockRejectedValueOnce(new Error("down"));
    const first = await loadAccountOverview(me, { chat: true });
    expect(first.conversations).toEqual({ ok: false });
    expect(first.questions).toMatchObject({ ok: true, value: { asked: 1 } });

    vi.spyOn(prisma.question, "findMany").mockRejectedValueOnce(new Error("down"));
    const second = await loadAccountOverview(me, { chat: true });
    expect(second.questions).toEqual({ ok: false });
    expect(second.conversations).toMatchObject({ ok: true, value: { total: 1 } });
  });
});

describe("memberSince", () => {
  it("answers when the account was made, and null for an id that is not an account", async () => {
    const me = await person("me@example.com");
    const made = new Date("2025-03-04T05:06:07.000Z");
    await prisma.user.update({ where: { id: me.id }, data: { createdAt: made } });
    expect(await memberSince(me.id)).toEqual(made);
    expect(await memberSince("0b0f6f0e-0000-4000-8000-00000000dead")).toBeNull();
  });
});
