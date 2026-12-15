import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/shared/lib/infra/prisma";
import { resetContent } from "./content-helpers";
import { article, staffUser } from "./search-helpers";

beforeEach(resetContent);
afterAll(async () => {
  await prisma.$disconnect();
});

const conversation = (data: { userId?: string; tokenHash?: string } = {}) => prisma.chatConversation.create({ data: { locale: "th", ...data } });
const turn = (conversationId: string, data: Record<string, unknown> = {}) =>
  prisma.chatTurn.create({ data: { conversationId, question: "ลงทะเบียนเรียนอย่างไร", outcome: "NO_ANSWER", ...data } as never });

describe("chat tables (spec 3 §4)", () => {
  it("stores a conversation of nobody, a turn without an answer and without feedback", async () => {
    const c = await conversation({ tokenHash: "a".repeat(64) });
    const t = await turn(c.id);
    expect(c).toMatchObject({ userId: null, locale: "th" });
    expect(t).toMatchObject({ outcome: "NO_ANSWER", answer: null, feedback: null, standaloneQuery: null });
  });

  it("deletes an account's conversations, their turns and their sources with the account", async () => {
    const owner = await prisma.user.create({ data: { email: "owner@example.com", name: "owner", emailVerified: true } });
    const made = await article(await staffUser(), { th: { title: "การลงทะเบียน", content: "<p>x</p>", status: "PUBLISHED" } });
    const c = await conversation({ userId: owner.id });
    const t = await turn(c.id, { outcome: "ANSWERED", answer: "ทำที่เว็บทะเบียน" });
    await prisma.chatTurnSource.create({ data: { turnId: t.id, articleId: made.id, locale: "th", title: "การลงทะเบียน", position: 1 } });
    const kept = await conversation({ tokenHash: "b".repeat(64) });

    await prisma.user.delete({ where: { id: owner.id } });

    expect((await prisma.chatConversation.findMany()).map((row) => row.id)).toEqual([kept.id]);
    expect(await prisma.chatTurn.count()).toBe(0);
    expect(await prisma.chatTurnSource.count()).toBe(0);
  });

  it("drops a source with its article and keeps the turn and its answer", async () => {
    const made = await article(await staffUser(), { th: { title: "การลงทะเบียน", content: "<p>x</p>", status: "PUBLISHED" } });
    const t = await turn((await conversation()).id, { outcome: "ANSWERED", answer: "ทำที่เว็บทะเบียน" });
    await prisma.chatTurnSource.create({ data: { turnId: t.id, articleId: made.id, locale: "th", title: "การลงทะเบียน", position: 1 } });

    await prisma.article.delete({ where: { id: made.id } });

    expect(await prisma.chatTurnSource.count()).toBe(0);
    expect((await prisma.chatTurn.findUniqueOrThrow({ where: { id: t.id } })).answer).toBe("ทำที่เว็บทะเบียน");
  });

  it("refuses the same article twice under one turn", async () => {
    const made = await article(await staffUser(), { th: { title: "การลงทะเบียน", content: "<p>x</p>", status: "PUBLISHED" } });
    const t = await turn((await conversation()).id, { outcome: "ANSWERED", answer: "x" });
    const source = { turnId: t.id, articleId: made.id, locale: "th" as const, title: "การลงทะเบียน" };
    await prisma.chatTurnSource.create({ data: { ...source, position: 1 } });
    await expect(prisma.chatTurnSource.create({ data: { ...source, position: 2 } })).rejects.toThrow();
  });
});
