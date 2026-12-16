import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { sweepOldConversations } from "@/features/chat/_internal/retention";
import { prisma } from "@/shared/lib/infra/prisma";
import { resetContent } from "./content-helpers";

const DAY = 24 * 60 * 60_000;
const NOW = new Date("2026-12-15T05:00:00Z");
const conversation = (lastMessageAt: Date) => prisma.chatConversation.create({ data: { locale: "th", tokenHash: "a".repeat(64), lastMessageAt } });

beforeEach(resetContent);
afterAll(() => prisma.$disconnect());

describe("sweepOldConversations (spec 3 §10)", () => {
  it("deletes a conversation whose last message is older than 90 days, with its turns and sources, and no other", async () => {
    const author = await prisma.user.create({ data: { email: "author@example.com", name: "author", emailVerified: true } });
    const article = await prisma.article.create({ data: { createdById: author.id } });
    const old = await conversation(new Date(NOW.getTime() - 90 * DAY - 60_000));
    const turn = await prisma.chatTurn.create({ data: { conversationId: old.id, question: "ก", outcome: "ANSWERED", answer: "ข" } });
    await prisma.chatTurnSource.create({ data: { turnId: turn.id, articleId: article.id, locale: "th", title: "ค", position: 1 } });
    const edge = await conversation(new Date(NOW.getTime() - 90 * DAY + 60_000));
    const fresh = await conversation(NOW);
    await prisma.chatTurn.create({ data: { conversationId: fresh.id, question: "ง", outcome: "NO_ANSWER" } });

    expect(await sweepOldConversations(NOW)).toBe(1);
    expect((await prisma.chatConversation.findMany({ select: { id: true } })).map((row) => row.id).sort()).toEqual([edge.id, fresh.id].sort());
    expect(await prisma.chatTurn.count()).toBe(1);
    expect(await prisma.chatTurnSource.count()).toBe(0);
    expect(await prisma.article.count()).toBe(1);
  });

  it("counts from the last message, not from when the conversation began", async () => {
    const started = await conversation(new Date(NOW.getTime() - DAY));
    await prisma.chatConversation.update({ where: { id: started.id }, data: { createdAt: new Date(NOW.getTime() - 200 * DAY) } });
    expect(await sweepOldConversations(NOW)).toBe(0);
    expect(await prisma.chatConversation.count()).toBe(1);
  });

  it("is 0 when there is nothing to delete", async () => {
    expect(await sweepOldConversations(NOW)).toBe(0);
  });
});
